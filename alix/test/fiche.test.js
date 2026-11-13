import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { composerFiche } from "../src/fiche/pdf.js";
import { ficheLibre } from "../src/fiche/libre.js";
import { anonymiser, outilAnnonces } from "../src/annonces.js";

// Une vraie image PNG de 1 × 1 pixel : pdf-lib la lit comme une photo.
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const CONTACT = { nom: "Grégory Lyonnet", fonction: "Fondateur", email: "gl@fourseasonsgroup.ch", telephone: "", site: "fourseasonsproperties.ch" };
const FICHE = {
  langue: "fr", titre: "Demeure de prestige avec vue sur le lac", adresse: "1223 Cologny, Genève", confidentiel: null,
  prix: "Prix sur demande", accroche: "Située sur une parcelle de plus de 3’000 m².",
  description: ["Édifiée en 1984, la propriété développe env. 960 m².", ["titre", "Atouts"], ["liste", ["Piscine", "Vue lac"]]],
  chiffres: [{ libelle: "Surface habitable", valeur: "960 m²" }, { libelle: "Chambres", valeur: "6" }, { libelle: "Salles de bains", valeur: "6" }, { libelle: "Pièces", valeur: "18" }],
  details: [["Type", "Maison individuelle"], ["Référence", "G8LR-2DW8"], ["Surface utile", "1’440 m²"]],
  equipements: ["Piscine", "Cheminée", "Garage", "Jardin"], reference: "G8LR-2DW8", photos: [], contact: CONTACT,
};

test("la fiche de marque porte le logo, les coordonnées et la marque en pied de page", async () => {
  const trace = [];
  const octets = await composerFiche(FICHE, [PNG, PNG, PNG], { version: "marque", trace });
  const doc = await PDFDocument.load(octets, { updateMetadata: false });
  // Couverture, texte, détails, puis deux photos sur une page.
  assert.equal(doc.getPageCount(), 4);
  assert.equal(doc.getPage(0).getWidth().toFixed(0), "595");
  for (const t of ["[logo]", "Grégory Lyonnet", "gl@fourseasonsgroup.ch", "FOUR SEASONS PROPERTIES", "VOTRE CONTACT", "1223 COLOGNY, GENÈVE", "Prix sur demande", "960", "m²", "ÉQUIPEMENTS ET PRESTATIONS"]) {
    assert.ok(trace.includes(t), `manque : ${t}`);
  }
  assert.equal(doc.getCreator(), "Four Seasons Properties");
});

test("un chiffre clé garde ses milliers entiers, l'unité à part", async () => {
  const trace = [];
  const chiffres = [{ libelle: "Surface du terrain", valeur: "3’000 m²" }, { libelle: "Surface habitable", valeur: "80 m² (858 sq ft)" }, { libelle: "Chambres", valeur: "—" }];
  await composerFiche({ ...FICHE, chiffres, contact: null }, [], { version: "anonyme", trace });
  for (const t of ["3’000", "m²", "80", "m² (858 sq ft)", "—"]) assert.ok(trace.includes(t), `manque : ${t}`);
});

test("la fiche anonyme ne dit rien de l'agence ni du courtier, métadonnées comprises", async () => {
  const trace = [];
  const doc = await PDFDocument.load(await composerFiche(FICHE, [PNG], { version: "anonyme", trace }), { updateMetadata: false });
  const tout = trace.join(" | ");
  for (const t of ["[logo]", "Lyonnet", "fourseasons", "FOUR SEASONS", "VOTRE CONTACT"]) assert.ok(!tout.includes(t), `trouvé : ${t}`);
  assert.equal(doc.getCreator() || "", "");
  assert.equal(doc.getProducer() || "", "");
  assert.equal(doc.getAuthor(), undefined);
});

test("Gambetta reste disponible", async () => {
  const trace = [];
  const doc = await PDFDocument.load(await composerFiche(FICHE, [PNG], { version: "marque", serif: "gambetta", trace }), { updateMetadata: false });
  assert.equal(doc.getPageCount(), 3);
  assert.ok(trace.includes("Demeure de prestige avec vue sur le lac"));
});

test("l'accroche n'est pas répétée quand la description commence par elle", async () => {
  const trace = [];
  await composerFiche({ ...FICHE, accroche: "Édifiée en 1984", contact: null }, [], { version: "anonyme", trace });
  assert.equal(trace.filter((t) => t.startsWith("Édifiée en 1984")).length, 1);
});

test("un caractère absent des polices est omis plutôt que dessiné en carré", async () => {
  const trace = [];
  await composerFiche({ ...FICHE, titre: "Villa ☀ du lac sud", contact: null }, [], { version: "anonyme", trace });
  assert.ok(trace.includes("Villa du lac sud"));
});

test("en Instrument Serif, l'écriture par défaut, « ² » devient un 2 en exposant", async () => {
  const trace = [];
  const octets = await composerFiche({ ...FICHE, titre: "Propriété de 650 m² avec vue", contact: null }, [PNG], { version: "anonyme", trace });
  assert.ok(trace.includes("Propriété de 650 m² avec vue"));
  const doc = await PDFDocument.load(octets, { updateMetadata: false });
  assert.equal(doc.getPageCount(), 3);
});

test("une image illisible ou d'un autre format est ignorée, la fiche part quand même", async () => {
  const doc = await PDFDocument.load(await composerFiche(FICHE, [new Uint8Array([1, 2, 3]), new TextEncoder().encode("RIFF....WEBP")], { version: "anonyme" }));
  assert.equal(doc.getPageCount(), 3);
});

test("une fiche libre : chiffres et libellés dans la langue, détails « libellé : valeur », prix par défaut", () => {
  const fr = ficheLibre({ titre: "Villa", chiffres: { surface: 1450, chambres: 5 }, details: ["Chauffage : Pompe à chaleur", "sans deux-points"], equipements: ["Piscine"] }, ["Un."], CONTACT);
  assert.deepEqual(fr.chiffres, [{ libelle: "Surface habitable", valeur: "1’450 m²" }, { libelle: "Chambres", valeur: "5" }]);
  assert.deepEqual(fr.details, [["Chauffage", "Pompe à chaleur"]]);
  assert.equal(fr.prix, "Prix sur demande");
  const en = ficheLibre({ titre: "Villa", langue: "en", chiffres: { surface: 1450 } }, [], { ...CONTACT, en: { fonction: "Founder" } });
  assert.deepEqual(en.chiffres, [{ libelle: "Living area", valeur: "1,450 m²" }]);
  assert.equal(en.prix, "Price on request");
  assert.equal(en.contact.fonction, "Founder");
});

// ── L'outil fiche_pdf, de bout en bout, avec un faux réseau ─────
const ENV = { GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "jeton-meta", GRAPH: "v26.0", META_NUMERO_ID: "N1" };
function reseau() {
  const requetes = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    requetes.push({ url: u, methode: o.method || "GET", entetes: o.headers || {}, corps: o.body });
    if (u.endsWith("/api/gestion/annonces/cologny-villa/fiche?langue=en")) return Response.json({ fiche: { ...FICHE, langue: "en", titre: "Distinguished residence", photos: ["/gestion/images/a.jpg", "/gestion/images/b.jpg", "/gestion/images/c.jpg"] } });
    if (u.endsWith("/api/gestion/resume")) return Response.json({ moi: { courtier: "gregory-lyonnet" }, courtiers: [{ slug: "gregory-lyonnet", ...CONTACT, en: { fonction: "Founder" } }] });
    if (u.startsWith("https://fourseasonsproperties.ch/gestion/images/")) return new Response(PNG);
    if (u.startsWith("https://graph.facebook.com/v26.0/media-")) return Response.json({ url: "https://lookaside.fbsbx.com/x", file_size: 100 });
    if (u.startsWith("https://lookaside.fbsbx.com/")) return new Response(PNG);
    if (u === "https://graph.facebook.com/v26.0/N1/media") return Response.json({ id: "document-meta-1" });
    if (u === "https://graph.facebook.com/v26.0/N1/messages") return Response.json({ messages: [{ id: "wamid" }] });
    return Response.json({ erreur: "?" }, { status: 404 });
  };
  return requetes;
}
const etat = (extra = {}) => ({ compte: "gl@fourseasonsgroup.ch", numero: "+41791252627", medias: [], tour: 1, ...extra });

test("une annonce du site : fiche dans la langue, photos lues avec la clé, PDF envoyé à la personne", async () => {
  const requetes = reseau();
  const r = await outilAnnonces(ENV, "fiche_pdf", { slug: "cologny-villa", version: "anonyme", langue: "en", photos_max: 2 }, etat());
  const photos = requetes.filter((q) => q.url.includes("/gestion/images/"));
  assert.equal(photos.length, 2, "photos_max est respecté");
  assert.ok(photos.every((q) => q.entetes.authorization === "Bearer " + "k".repeat(40) && q.entetes["x-gestion-compte"] === "gl@fourseasonsgroup.ch"));
  const depot = requetes.find((q) => q.url.endsWith("/N1/media"));
  const fichier = depot.corps.get("file");
  assert.equal(fichier.type, "application/pdf");
  assert.equal(fichier.name, "distinguished-residence-en.pdf");
  const pdf = await PDFDocument.load(new Uint8Array(await fichier.arrayBuffer()), { updateMetadata: false });
  assert.equal(pdf.getCreator() || "", "", "anonyme jusque dans les métadonnées");
  assert.equal(pdf.getProducer() || "", "");
  const message = JSON.parse(requetes.find((q) => q.url.endsWith("/N1/messages")).corps);
  assert.equal(message.to, "41791252627");
  assert.deepEqual(message.document, { id: "document-meta-1", filename: "distinguished-residence-en.pdf", caption: "Distinguished residence" });
  assert.match(r, /anonyme, anglais, 2 photo/);
});

test("un bien hors du site : il faut une photo, puis la fiche part avec les coordonnées du courtier", async () => {
  const requetes = reseau();
  const medias = [{ n: 1, id: "media-1", genre: "image", type: "image/jpeg" }, { n: 2, id: "media-2", genre: "document", type: "application/pdf" }];
  await assert.rejects(outilAnnonces(ENV, "fiche_pdf", { version: "marque", langue: "fr", titre: "Villa" }, etat({ medias })), /au moins une photo/);
  await assert.rejects(outilAnnonces(ENV, "fiche_pdf", { version: "marque", langue: "fr", titre: "Villa", medias: [2] }, etat({ medias })), /pas une photo/);
  await assert.rejects(outilAnnonces(ENV, "fiche_pdf", { version: "marque", langue: "fr", medias: [1] }, etat({ medias })), /titre/);
  const r = await outilAnnonces(ENV, "fiche_pdf", {
    version: "marque", langue: "fr", titre: "Villa Les Cèdres", adresse: "1245 Collonge-Bellerive", prix: "CHF 6’900’000.-",
    description: "Une villa.\n\n- Piscine", chiffres: { surface: 380, chambres: 5 }, medias: [1],
  }, etat({ medias }));
  assert.ok(requetes.some((q) => q.url.endsWith("/api/gestion/resume")), "les coordonnées viennent du site");
  const fichier = requetes.find((q) => q.url.endsWith("/N1/media")).corps.get("file");
  assert.equal(fichier.name, "villa-les-cedres.pdf");
  const pdf = await PDFDocument.load(new Uint8Array(await fichier.arrayBuffer()), { updateMetadata: false });
  assert.equal(pdf.getAuthor(), "Grégory Lyonnet");
  assert.match(r, /avec logo et coordonnées, français, 1 photo/);
});

test("anonyme par défaut : sans version demandée, ni logo ni coordonnées, nom de fichier neutre", async () => {
  const requetes = reseau();
  const r = await outilAnnonces(ENV, "fiche_pdf", { slug: "cologny-villa", langue: "en", photos_max: 1 }, etat());
  assert.match(r, /\(distinguished-residence-en\.pdf, anonyme,/);
  const fichier = requetes.find((q) => q.url.endsWith("/N1/media")).corps.get("file");
  const pdf = await PDFDocument.load(new Uint8Array(await fichier.arrayBuffer()), { updateMetadata: false });
  assert.equal(pdf.getCreator() || "", "");
  assert.equal(pdf.getAuthor() || "", "");
});

test("la fiche anonyme perd sa référence et toute ligne qui nomme l'agence", () => {
  const f = anonymiser({ contact: { nom: "Greg" }, reference: "G8LR-2DW8", details: [["Type", "Villa"], ["Référence", "G8LR-2DW8"], ["Reference", "G8LR-2DW8"], ["Agence", "Four Seasons Properties"], ["Chambres", "5"]] });
  assert.equal(f.contact, null);
  assert.equal(f.reference, null);
  assert.deepEqual(f.details, [["Type", "Villa"], ["Chambres", "5"]]);
});
