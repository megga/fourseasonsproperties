// Les photos d'une plaquette PDF (Greg, 15.11.2026) : Alix les sort du fichier
// elle-même, écarte logos, petites images, plans et doublons, garde les plus
// belles, et crée l'annonce avec, la plaquette rangée comme document.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync, inflateSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import { dimensionsJpeg, imagesDuPdf, octetsMedia, photosDuPdf } from "../src/photos-pdf.js";
import { outilAnnonces } from "../src/annonces.js";
import { typeImage } from "../src/fiche/pdf.js";

// Un JPEG minimal : SOI, un commentaire qui le rend unique, l'en-tête SOF0 (taille, composantes), EOI.
function jpeg(largeur, hauteur, composantes = 3, marque = "x") {
  const com = [...Buffer.from(`photo ${marque} `.repeat(20))];
  const sof = [0xff, 0xc0, 0, 8 + 3 * composantes, 8, hauteur >> 8, hauteur & 255, largeur >> 8, largeur & 255, composantes];
  for (let c = 1; c <= composantes; c++) sof.push(c, 0x11, 0);
  return new Uint8Array([0xff, 0xd8, 0xff, 0xfe, (com.length + 2) >> 8, (com.length + 2) & 255, ...com, ...sof, 0xff, 0xd9]);
}

// Un vrai PNG RVB, uni, pour l'image que pdf-lib range en Flate.
function pngUni(largeur, hauteur) {
  const ligne = Buffer.alloc(1 + largeur * 3, 0);
  for (let x = 0; x < largeur; x++) ligne.set([200, 120, 40], 1 + x * 3);
  const brut = Buffer.concat(Array.from({ length: hauteur }, () => ligne));
  const crc = (b) => { let c = ~0; for (const o of b) { c ^= o; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return ~c >>> 0; };
  const bloc = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(largeur, 0); ihdr.writeUInt32BE(hauteur, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloc("IHDR", ihdr), bloc("IDAT", deflateSync(brut)), bloc("IEND", Buffer.alloc(0))]));
}

const FACADE = jpeg(1600, 1000, 3, "facade");
const SEJOUR = jpeg(1200, 900, 3, "sejour");
async function plaquette() {
  const doc = await PDFDocument.create();
  const page = (img, l, h) => doc.addPage([600, 800]).drawImage(img, { x: 0, y: 0, width: l, height: h });
  page(await doc.embedJpg(jpeg(240, 80, 3, "logo")), 120, 40); // le logo : trop petit
  page(await doc.embedJpg(FACADE), 600, 375);
  page(await doc.embedJpg(jpeg(1400, 1000, 1, "plan")), 600, 430); // un plan, en gris
  page(await doc.embedJpg(jpeg(3000, 600, 3, "bandeau")), 600, 120); // un bandeau
  page(await doc.embedJpg(SEJOUR), 600, 450);
  page(await doc.embedJpg(SEJOUR), 600, 450); // la même photo, posée deux fois
  page(await doc.embedPng(pngUni(700, 600)), 600, 514);
  return new Uint8Array(await doc.save({ useObjectStreams: true }));
}

test("l'en-tête d'un JPEG : sa taille et ses composantes", () => {
  assert.deepEqual(dimensionsJpeg(jpeg(1600, 1000)), { largeur: 1600, hauteur: 1000, composantes: 3 });
});

test("dans une plaquette : les photos, sans logo, plan, bandeau ni doublon, dans l'ordre du fichier", async () => {
  const pdf = await plaquette();
  const images = imagesDuPdf(pdf);
  assert.deepEqual(images.map((x) => [x.mode, x.largeur, x.hauteur]), [["jpeg", 1600, 1000], ["jpeg", 1200, 900], ["flate", 700, 600]]);
  const { octetsImage } = await import("../src/photos-pdf.js");
  assert.deepEqual(await octetsImage(pdf, images[0]), FACADE, "le JPEG sort octet pour octet");
  const png = await octetsImage(pdf, images[2]);
  assert.equal(typeImage(png), "png");
  // Le PNG refait se relit : 600 lignes de 1 + 700 × 3 octets, la couleur d'origine.
  const idat = png.subarray(8 + 25 + 8, png.length - 12 - 4);
  const lignes = inflateSync(idat);
  assert.equal(lignes.length, 600 * (1 + 700 * 3));
  assert.deepEqual([...lignes.subarray(1, 4)], [200, 120, 40]);
});

// Meta (le PDF reçu) et la gestion du site, avec les requêtes reçues.
function reseau(pdf, id) {
  const requetes = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    requetes.push({ url: u, methode: o.method || "GET", corps: o.body });
    if (u === `https://graph.facebook.com/v26.0/${id}`) return Response.json({ url: `https://lookaside.fbsbx.com/${id}`, file_size: pdf.length });
    if (u === `https://lookaside.fbsbx.com/${id}`) return new Response(pdf);
    const chemin = u.replace("https://fourseasonsproperties.ch/api/gestion", "");
    if (chemin === "/annonces" && o.method === "POST") return Response.json({ annonce: { slug: "geneve-mont-blanc" } }, { status: 201 });
    if (chemin === "/annonces/geneve-mont-blanc/photos") return Response.json({ photos: o.body.getAll("fichier").length, enLigne: true }, { status: 201 });
    if (chemin.startsWith("/annonces/geneve-mont-blanc/documents")) return Response.json({ documents: 1 }, { status: 201 });
    return Response.json({ erreur: "inattendu" }, { status: 404 });
  };
  return requetes;
}
const ENV = { ANNONCES_COMPTES: JSON.stringify({ "+41791112233": "gl@fourseasonsgroup.ch" }), GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "jeton", GRAPH: "v26.0" };

test("Greg envoie sa plaquette : Alix en sort les photos, crée l'annonce avec, et range le PDF", async () => {
  const pdf = await plaquette();
  const requetes = reseau(pdf, "pdf-plaquette-1");
  const etat = { compte: "gl@fourseasonsgroup.ch", numero: "+41791112233", tour: 1, aConfirmer: null, medias: [{ n: 1, id: "pdf-plaquette-1", genre: "document", type: "application/pdf", nom: "6003 Plaquette de vente.pdf" }] };
  // Le choix des plus belles (Gemini) : ici, le séjour en couverture, puis la façade ; le PNG écarté.
  const choisir = async (env, octets, { max }) => [octets[1], octets[0]].slice(0, max);
  const lirePh = async (env, medias, envoi, octetsDe) => medias.forEach((m) => { assert.ok(octetsDe(m)); m.lecture = m.n === 2 ? "Séjour, vue sur le lac" : "Façade, jardin"; });
  const r = await photosDuPdf(ENV, { media: 1 }, etat, { choisir, lirePh });
  assert.match(r, /2 photo\(s\) sortie\(s\) du PDF 1 \(« 6003 Plaquette de vente\.pdf »\).*média\(s\) 2, 3/);
  assert.match(r, /ne redemande pas les photos/);
  assert.match(r, /média 2 : Séjour, vue sur le lac/);
  assert.deepEqual(etat.medias.slice(1).map((m) => [m.n, m.genre, m.type, m.depuis]), [[2, "image", "image/jpeg", 1], [3, "image", "image/jpeg", 1]]);
  assert.deepEqual(await octetsMedia(ENV, etat.medias[1]), SEJOUR, "la photo se relit du PDF");
  // Rappelé : les mêmes photos, sans tout refaire.
  assert.match(await photosDuPdf(ENV, { media: 1 }, etat, { choisir: () => assert.fail("pas deux fois") }), /média\(s\) 2, 3/);

  // Le brouillon, puis la création à son oui (textes dictés : pas de rédaction ici).
  const textes = { titre: "Maison au Mont-Blanc", titre_en: "House at Mont-Blanc", accroche: "Une maison de caractère.", accroche_en: "A house of character.", description: "Une maison lumineuse.", description_en: "A bright house." };
  const brouillon = await outilAnnonces(ENV, "preparer_annonce", { commune: "geneve", categorie: "Maison", transaction: "vente", adresse: "Quai du Mont-Blanc 10, 1201 Genève", prix: { montant: 11500000, devise: "CHF" }, medias: [2, 3], pdf: 1, ...textes }, etat);
  assert.match(brouillon, /2 photo\(s\), la plaquette PDF en document/);
  etat.tour = 2;
  const cree = await outilAnnonces(ENV, "creer_annonce", {}, etat);
  assert.match(cree, /Annonce créée, slug geneve-mont-blanc, avec 2 photo\(s\).*La plaquette PDF est rangée sur sa fiche/);
  const photos = requetes.find((q) => q.url.endsWith("/geneve-mont-blanc/photos"));
  const fichiers = photos.corps.getAll("fichier");
  assert.deepEqual(new Uint8Array(await fichiers[0].arrayBuffer()), SEJOUR, "la couverture choisie d'abord");
  const doc = requetes.find((q) => q.url.includes("/geneve-mont-blanc/documents?"));
  const q = new URL(doc.url).searchParams;
  assert.deepEqual([q.get("titre"), q.get("titre_en"), q.get("nom")], ["Plaquette", "Brochure", "6003 Plaquette de vente.pdf"]);
  assert.equal(doc.corps.length, pdf.length);
  assert.equal(etat.medias[0].range, "geneve-mont-blanc");
});

test("un PDF sans photo : Alix le dit, et un autre média n'est pas un PDF", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([600, 800]).drawText("Plaquette");
  const pdf = new Uint8Array(await doc.save());
  reseau(pdf, "pdf-texte-1");
  const etat = { medias: [{ n: 1, id: "pdf-texte-1", genre: "document", type: "application/pdf", nom: "texte.pdf" }, { n: 2, id: "img", genre: "image", type: "image/jpeg" }] };
  assert.match(await photosDuPdf(ENV, { media: 1 }, etat), /Aucune photo n'a pu être sortie de ce PDF/);
  await assert.rejects(photosDuPdf(ENV, { media: 2 }, etat), /pas un PDF/);
  await assert.rejects(photosDuPdf(ENV, { media: 9 }, etat), /inconnu/);
});

test("une image Flate au prédicteur PNG, à la longueur donnée par référence, devient un PNG sans tout décompresser", async () => {
  const { octetsImage } = await import("../src/photos-pdf.js");
  const ligne = Buffer.alloc(1 + 700 * 3, 0);
  for (let x = 0; x < 700; x++) ligne.set([10, 20, 30], 1 + x * 3);
  const donnees = deflateSync(Buffer.concat(Array.from({ length: 500 }, () => ligne)));
  const pdf = new Uint8Array(Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /XObject /Subtype /Image /Width 700 /Height 500 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /Columns 700 >> /Length 2 0 R >>\nstream\n"),
    donnees,
    Buffer.from(`\nendstream\nendobj\n2 0 obj\n${donnees.length}\nendobj\n%%EOF`),
  ]));
  const [im] = imagesDuPdf(pdf);
  assert.deepEqual([im.mode, im.png, im.fin - im.debut], ["flate", true, donnees.length]);
  const png = await octetsImage(pdf, im);
  assert.equal(typeImage(png), "png");
  assert.deepEqual([...inflateSync(png.subarray(41, png.length - 16)).subarray(1, 4)], [10, 20, 30]);
});
