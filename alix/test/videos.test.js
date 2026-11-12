// Les vidéos : reçues sur WhatsApp, déposées en flux dans R2, inscrites par la
// gestion ; envoyées dans la meilleure qualité, par un lien signé. Le réseau,
// Meta et R2 sont simulés.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lireEntrants } from "../src/meta.js";
import { outilAnnonces, decrireMedia } from "../src/annonces.js";
import { lienSigne, maniere } from "../src/videos.js";

const Mo = 1024 * 1024;
const ENV = (fichiers) => ({ GESTION_URL: "https://fourseasonsproperties.ch", GESTION_ALIX_CLE: "k".repeat(40), META_TOKEN: "j", META_NUMERO_ID: "N1", GRAPH: "v26.0", FICHIERS: fichiers });
const etat = (medias = []) => ({ compte: "gl@fourseasonsgroup.ch", numero: "+41791252627", medias, aConfirmer: null, tour: 1 });

function bucket(objets = {}) {
  const m = new Map(Object.entries(objets));
  return {
    m,
    put: async (cle, corps, o) => {
      const octets = new Uint8Array(await new Response(corps).arrayBuffer());
      m.set(cle, { size: octets.length, httpMetadata: o.httpMetadata });
    },
    head: async (cle) => m.get(cle) ?? null,
    delete: async (cle) => m.delete(cle),
  };
}

function reseau({ taille = 3 * Mo, type = "video/mp4", gestionEchoue = false, videos = [] } = {}) {
  const r = { gestion: [], meta: [], telechargements: 0 };
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    const corps = o.body && typeof o.body === "string" ? JSON.parse(o.body) : null;
    if (u === "https://graph.facebook.com/v26.0/MEDIA1") return Response.json({ url: "https://lookaside.fbsbx.com/m1", file_size: taille, mime_type: type });
    if (u === "https://lookaside.fbsbx.com/m1") {
      r.telechargements++;
      return new Response(new Uint8Array(1000), { headers: { "content-length": "1000" } });
    }
    if (u.startsWith("https://graph.facebook.com/v26.0/N1/messages")) {
      r.meta.push(corps);
      return Response.json({});
    }
    const chemin = u.replace("https://fourseasonsproperties.ch/api/gestion", "");
    if (u.includes("/api/gestion/")) {
      r.gestion.push([o.method, chemin, corps]);
      if (o.method === "POST" && gestionEchoue) return Response.json({ erreur: "La vidéo n'est pas dans le stockage." }, { status: 400 });
      if (o.method === "POST") return Response.json({ videos: 1 }, { status: 201 });
      if (o.method === "DELETE") return Response.json({ videos: 0, retiree: "x" });
      return Response.json({ annonce: { slug: "cologny-villa", titre: "Villa vue lac", localite: "Cologny", videos } });
    }
    return Response.json({}, { status: 404 });
  };
  return r;
}

test("une vidéo reçue : en vidéo (compressée) ou en document (qualité d'origine)", () => {
  const evenement = (m) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "N1" }, messages: [{ from: "41791252627", id: "w1", timestamp: "1", ...m }] } }] }] });
  const [v] = lireEntrants(evenement({ type: "video", video: { id: "V1", mime_type: "video/mp4", caption: "Cologny" } }), "N1");
  assert.deepEqual(v.media, { id: "V1", genre: "video", type: "video/mp4", compressee: true });
  assert.equal(v.texte, "Cologny");
  const [d] = lireEntrants(evenement({ type: "document", document: { id: "D1", mime_type: "video/quicktime", filename: "visite.mov" } }), "N1");
  assert.deepEqual(d.media, { id: "D1", genre: "video", type: "video/quicktime", nom: "visite.mov" });
  assert.equal(decrireMedia({ ...v.media, n: 3 }), "[Vidéo reçue : média 3, compressée par WhatsApp]");
  assert.equal(decrireMedia({ ...d.media, n: 4 }), "[Vidéo reçue : média 4, qualité d'origine, « visite.mov »]");
});

test("ajouter une vidéo : en flux dans R2, puis inscrite par la gestion", async () => {
  const r = reseau();
  const b = bucket();
  const e = etat([{ n: 1, id: "MEDIA1", genre: "video", type: "video/mp4", compressee: true }]);
  const dit = await outilAnnonces(ENV(b), "ajouter_video", { slug: "cologny-villa", media: 1, titre: "Visite", titre_en: "Tour" }, e);
  const [cle] = [...b.m.keys()];
  assert.match(cle, /^videos\/cologny-villa-visite-[0-9a-f]{8}\.mp4$/);
  assert.equal(b.m.get(cle).httpMetadata.contentType, "video/mp4");
  assert.deepEqual(r.gestion[0], ["POST", "/annonces/cologny-villa/videos", { fichier: cle.slice(7), titre: "Visite", titre_en: "Tour" }]);
  assert.match(dit, /^Vidéo « Visite » ajoutée à l'annonce \(3,1 Mo, compressée par WhatsApp\), 1 vidéo\(s\) en tout\..*renvoyer comme document/);
  assert.equal(e.medias[0].range, "cologny-villa");
});

test("une vidéo trop lourde n'est pas téléchargée ; un refus de la gestion retire le fichier de R2", async () => {
  let r = reseau({ taille: 150 * Mo });
  const b = bucket();
  const e = etat([{ n: 1, id: "MEDIA1", genre: "video", type: "video/mp4" }]);
  await assert.rejects(outilAnnonces(ENV(b), "ajouter_video", { slug: "cologny-villa", media: 1, titre: "Visite", titre_en: "Tour" }, e), /trop lourd \(157 Mo\)/);
  assert.equal(r.telechargements, 0);
  r = reseau({ gestionEchoue: true });
  await assert.rejects(outilAnnonces(ENV(b), "ajouter_video", { slug: "cologny-villa", media: 1, titre: "Visite", titre_en: "Tour" }, e), /pas dans le stockage/);
  assert.equal(b.m.size, 0);
  await assert.rejects(outilAnnonces(ENV(b), "ajouter_video", { slug: "cologny-villa", media: 2, titre: "x", titre_en: "x" }, e), /n'est pas une vidéo reçue/);
});

test("un lien vidéo s'ajoute sans R2 ; retirer une vidéo", async () => {
  const r = reseau();
  assert.match(await outilAnnonces(ENV(null), "ajouter_video", { slug: "cologny-villa", lien: "https://youtu.be/abcdef1", titre: "Vue du ciel", titre_en: "Aerial view" }, etat()), /^Lien vidéo « Vue du ciel » ajouté/);
  assert.deepEqual(r.gestion[0][2], { lien: "https://youtu.be/abcdef1", titre: "Vue du ciel", titre_en: "Aerial view" });
  assert.match(await outilAnnonces(ENV(null), "retirer_video", { slug: "cologny-villa", numero: 1 }, etat()), /^Vidéo 1 retirée ; il en reste 0/);
});

test("la meilleure qualité : en vidéo jusqu'à 16 Mo en MP4, sinon en document jusqu'à 100 Mo, sinon le lien de la fiche", () => {
  assert.equal(maniere(10 * Mo, "video/mp4"), "video");
  assert.equal(maniere(10 * Mo, "video/quicktime"), "document");
  assert.equal(maniere(60 * Mo, "video/mp4"), "document");
  assert.equal(maniere(300 * Mo, "video/mp4"), "lien");
});

test("envoyer les vidéos : par lien signé que WhatsApp va chercher, sans passer par la mémoire", async () => {
  const r = reseau({ videos: [["cologny-villa-visite-aa.mp4", "Visite"], ["cologny-villa-drone-bb.mp4", "Drone"], ["https://youtu.be/abcdef1", "Vue du ciel"]] });
  const b = bucket({ "videos/cologny-villa-visite-aa.mp4": { size: 12 * Mo, httpMetadata: { contentType: "video/mp4" } }, "videos/cologny-villa-drone-bb.mp4": { size: 80 * Mo, httpMetadata: { contentType: "video/mp4" } } });
  const dit = await outilAnnonces(ENV(b), "envoyer_video", { slug: "cologny-villa" }, etat());
  const [video, document, lien] = r.meta;
  assert.equal(video.type, "video");
  assert.match(video.video.link, /^https:\/\/fourseasonsproperties\.ch\/videos\/cologny-villa-visite-aa\.mp4\?jeton=\d+\.[0-9a-f]{64}$/);
  assert.equal(video.video.caption, "Villa vue lac, Cologny : Visite");
  assert.equal(document.type, "document");
  assert.equal(document.document.filename, "villa-vue-lac-drone.mp4");
  assert.equal(lien.type, "text");
  assert.equal(lien.text.preview_url, true);
  assert.match(dit, /1 \(en vidéo, 13 Mo\), 2 \(en document, qualité d'origine, 84 Mo\), 3 \(lien\)/);
});

test("le lien signé : celui que le site vérifie", async () => {
  const lien = await lienSigne(ENV(null), "x-visite.mp4", Date.parse("2026-11-12T12:00:00Z"));
  const [, fin, signature] = /jeton=(\d+)\.([0-9a-f]{64})$/.exec(lien);
  assert.equal(Number(fin), Date.parse("2026-11-12T13:00:00Z") / 1000);
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("k".repeat(40)), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  assert.ok(await crypto.subtle.verify("HMAC", k, Uint8Array.from(signature.match(/../g), (h) => parseInt(h, 16)), new TextEncoder().encode(`video:x-visite.mp4:${fin}`)));
});
