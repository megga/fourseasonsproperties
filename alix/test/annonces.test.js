import { test } from "node:test";
import assert from "node:assert/strict";
import { CONSIGNES_ANNONCES, compteDe, contexteAnnonces, decrireMedia, depuisTexte, OUTILS_ANNONCES, outilAnnonces, versTexte } from "../src/annonces.js";
import { lireEntrants } from "../src/meta.js";

const ENV = {
  ANNONCES_COMPTES: JSON.stringify({ "+41 79 111 22 33": "gregory@myproperties.ch" }),
  GESTION_ALIX_CLE: "k".repeat(40),
  GESTION_URL: "https://fourseasonsproperties.ch/",
  META_TOKEN: "jeton-meta",
  GRAPH: "v26.0",
};
const RESUME = {
  moi: { courtier: "gregory-lyonnet", role: "admin", via: "alix" },
  choix: { communes: [{ slug: "cologny", nom: "Cologny" }, { slug: "marbella", nom: "Marbella" }] },
  annonces: [
    { slug: "geneve-attique", titre: "Attique", localite: "Genève", adresse: "1206 Genève", prix: "CHF 3’000’000.-", courtier: "camille-mermoud", photos: 8, documents: 0, enLigne: true },
    { slug: "cologny-villa", titre: "Villa avec vue", localite: "Cologny", adresse: "1223 Cologny", reference: "G8LR", prix: "Prix sur demande", courtier: "gregory-lyonnet", photos: 12, documents: 1, enLigne: true },
  ],
};
const ANNONCE = { slug: "cologny-villa", titre: "Villa avec vue", localite: "Cologny", adresse: "1223 Cologny", categorie: "Villa", transaction: "vente", prix: "Prix sur demande", accroche: "A", description: ["Un.", ["liste", ["x", "y"]]], photos: [["a.jpg", "a"]], documents: [], en: { titre: "Villa with a view", accroche: "A", description: ["One.", ["liste", ["x", "y"]]] } };

// Un faux réseau : la gestion du site et l'API de Meta, avec les requêtes reçues.
function reseau() {
  const requetes = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    requetes.push({ url: u, methode: o.method || "GET", entetes: o.headers || {}, corps: o.body });
    if (u.startsWith("https://graph.facebook.com/v26.0/media-")) return Response.json({ url: "https://lookaside.fbsbx.com/fichier/" + u.split("/").pop(), file_size: 1000 });
    if (u.startsWith("https://lookaside.fbsbx.com/")) return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));
    const chemin = u.replace("https://fourseasonsproperties.ch/api/gestion", "");
    if (chemin === "/resume") return Response.json(RESUME);
    if (chemin === "/annonces/cologny-villa" && (o.method || "GET") === "GET") return Response.json({ sha: "sha-1", annonce: ANNONCE });
    if (chemin === "/annonces/cologny-villa" && o.method === "PUT") return Response.json({ sha: "sha-2", annonce: { ...ANNONCE, titre: "Nouveau", prix: "CHF 4’000’000.-" } });
    if (chemin === "/annonces/cologny-villa" && o.method === "DELETE") return Response.json({ supprimee: "cologny-villa", titre: "Villa avec vue" });
    if (chemin === "/annonces/cologny-villa/visibilite" && o.method === "PUT") return Response.json({ masquee: JSON.parse(o.body).masquee, annonce: ANNONCE });
    if (chemin === "/annonces" && o.method === "POST") return Response.json({ annonce: { slug: "cologny-nouvelle" } }, { status: 201 });
    if (chemin === "/annonces/cologny-villa/photos") return Response.json({ photos: 14, enLigne: true }, { status: 201 });
    if (chemin === "/annonces/cologny-nouvelle/photos") return Response.json({ photos: o.body.getAll("fichier").length, enLigne: true }, { status: 201 });
    if (chemin.startsWith("/annonces/cologny-villa/documents")) return Response.json({ documents: 2 }, { status: 201 });
    if (chemin === "/annonces/inconnue") return Response.json({ erreur: "Annonce introuvable." }, { status: 404 });
    return Response.json({ erreur: "Introuvable." }, { status: 404 });
  };
  return requetes;
}
const etat = (extra = {}) => ({ compte: "gregory@myproperties.ch", medias: [], aConfirmer: null, derniere: null, tour: 1, ...extra });

test("seul un numéro d'ANNONCES_COMPTES gère des annonces, quel que soit son format", () => {
  assert.equal(compteDe(ENV, "+41791112233"), "gregory@myproperties.ch");
  assert.equal(compteDe(ENV, "41 79 111 22 33"), "gregory@myproperties.ch");
  assert.equal(compteDe(ENV, "+41790000000"), null);
  assert.equal(compteDe({ ...ENV, GESTION_ALIX_CLE: "" }, "+41791112233"), null);
  assert.equal(compteDe({ ...ENV, ANNONCES_COMPTES: "pas du json" }, "+41791112233"), null);
});

test("chaque appel à la gestion porte la clé et le compte", async () => {
  const requetes = reseau();
  const r = await outilAnnonces(ENV, "lister_annonces", { recherche: "cologny" }, etat());
  assert.match(r, /cologny-villa \| Villa avec vue, Cologny/);
  assert.doesNotMatch(r, /geneve-attique/);
  assert.equal(requetes[0].url, "https://fourseasonsproperties.ch/api/gestion/resume");
  assert.equal(requetes[0].entetes.authorization, "Bearer " + "k".repeat(40));
  assert.equal(requetes[0].entetes["x-gestion-compte"], "gregory@myproperties.ch");
});

test("la recherche ignore les accents et trouve une référence", async () => {
  reseau();
  assert.match(await outilAnnonces(ENV, "lister_annonces", { recherche: "geneve" }, etat()), /geneve-attique/);
  assert.match(await outilAnnonces(ENV, "lister_annonces", { recherche: "g8lr" }, etat()), /cologny-villa/);
});

test("modifier relit la version, puis envoie les seuls champs donnés, dans les deux langues", async () => {
  const requetes = reseau();
  const r = await outilAnnonces(ENV, "modifier_annonce", { slug: "cologny-villa", titre: "Nouvelle villa face au lac", titre_en: "New villa facing the lake", accroche: "", prix: { montant: 4000000, devise: "CHF" } }, etat());
  const put = requetes.find((q) => q.methode === "PUT");
  assert.deepEqual(JSON.parse(put.corps), { sha: "sha-1", champs: { titre: "Nouvelle villa face au lac", en: { titre: "New villa facing the lake" }, prix: { montant: 4000000, devise: "CHF" } } });
  assert.match(r, /Nouveau, CHF 4’000’000/);
});

test("une description se convertit en blocs, et retour", () => {
  const texte = "Un paragraphe\nsur deux lignes.\n\n## Atouts\n\n- Piscine\n- Vue lac";
  assert.deepEqual(depuisTexte(texte), ["Un paragraphe sur deux lignes.", ["titre", "Atouts"], ["liste", ["Piscine", "Vue lac"]]]);
  assert.deepEqual(depuisTexte(versTexte(depuisTexte(texte))), depuisTexte(texte));
});

// Créer : le brouillon d'abord (preparer_annonce), puis, au message suivant, creer_annonce.
async function creer(e, champs) {
  const brouillon = await outilAnnonces(ENV, "preparer_annonce", champs, e);
  e.tour += 1;
  return { brouillon, cree: await outilAnnonces(ENV, "creer_annonce", {}, e) };
}

test("créer envoie l'annonce complète et retient son slug", async () => {
  const requetes = reseau();
  const e = etat();
  await creer(e, {
    commune: "cologny", categorie: "Villa", transaction: "location", adresse: "1223 Cologny, Genève",
    titre: "Villa familiale avec jardin", titre_en: "Family villa with a garden", accroche: "A", accroche_en: "A", description: "Un.\n\n- x\n- y", description_en: "One.\n\n- x\n- y",
    prix: { montant: 25000, devise: "CHF", periode: "mois" }, chambres: 4,
  });
  const champs = JSON.parse(requetes.at(-1).corps).champs;
  assert.equal(champs.localite, "cologny");
  assert.deepEqual(champs.description, ["Un.", ["liste", ["x", "y"]]]);
  assert.deepEqual(champs.en.description, ["One.", ["liste", ["x", "y"]]]);
  assert.deepEqual(champs.prix, { montant: 25000, devise: "CHF", periode: "mois" });
  assert.equal(champs.chambres, 4);
  assert.equal(e.derniere, "cologny-nouvelle");
});

// Une annonce dictée : le vocal transcrit et les photos arrivent ensemble ; à son oui, l'annonce est créée avec ses photos.
const DICTEE = {
  commune: "cologny", categorie: "Villa", transaction: "vente", adresse: "1223 Cologny, Genève", adresse_en: "1223 Cologny, Geneva",
  titre: "Villa familiale", titre_en: "Family villa", accroche: "A", accroche_en: "A", description: "Un.", description_en: "One.",
  prix: { montant: 8500000, devise: "CHF" }, surface: 320, chambres: 5,
};
const medias = (n) => Array.from({ length: n }, (_, i) => ({ n: i + 1, id: `media-${i + 1}`, genre: "image", type: "image/jpeg" }));

test("annonce dictée : créée puis ses photos rangées, dans l'ordre reçu, en un tour", async () => {
  const requetes = reseau();
  const e = etat({ medias: medias(3) });
  const { cree: r } = await creer(e, { ...DICTEE, medias: [1, 2, 3] });
  assert.match(r, /Annonce créée, slug cologny-nouvelle, avec 3 photo\(s\) : elle sera en ligne/);
  const ordre = requetes.map((q) => q.url.replace("https://fourseasonsproperties.ch/api/gestion", "")).filter((u) => !u.startsWith("http"));
  assert.deepEqual(ordre, ["/annonces", "/annonces/cologny-nouvelle/photos"]);
  assert.deepEqual(requetes.at(-1).corps.getAll("fichier").map((f) => f.name), ["media-1", "media-2", "media-3"]);
  assert.ok(e.medias.every((m) => m.range === "cologny-nouvelle"));
  assert.equal(JSON.parse(requetes[0].corps).champs.medias, undefined, "les numéros de média ne vont pas au site");
});

test("annonce dictée : un numéro de média faux n'écrit rien ; plus de 20 photos partent en deux envois", async () => {
  let requetes = reseau();
  await assert.rejects(outilAnnonces(ENV, "preparer_annonce", { ...DICTEE, medias: [1, 9] }, etat({ medias: medias(2) })), /inconnu/);
  assert.equal(requetes.length, 0);
  requetes = reseau();
  const { cree: r } = await creer(etat({ medias: medias(25) }), { ...DICTEE, medias: medias(25).map((m) => m.n) });
  assert.equal(requetes.filter((q) => q.url.endsWith("/photos")).length, 2);
  assert.match(r, /avec 5 photo\(s\)/, "le nombre que rend la gestion après le dernier envoi");
});

test("les consignes disent comment créer une annonce d'un message vocal", () => {
  assert.match(CONSIGNES_ANNONCES, /message vocal/);
  assert.match(CONSIGNES_ANNONCES, /Ne demande que ce qui manque/);
});

test("supprimer se fait en deux temps, jamais dans le même message", async () => {
  const requetes = reseau();
  const e = etat({ tour: 5 });
  assert.match(await outilAnnonces(ENV, "supprimer_annonce", { slug: "cologny-villa" }, e), /À confirmer \(supprimer\) : « Villa avec vue », Cologny/);
  await assert.rejects(outilAnnonces(ENV, "confirmer_action", { slug: "cologny-villa" }, e), /pas encore confirmé/);
  assert.ok(!requetes.some((q) => q.methode === "DELETE"));
  e.tour = 6;
  await assert.rejects(outilAnnonces(ENV, "confirmer_action", { slug: "autre" }, e), /aucun geste préparé/);
  assert.match(await outilAnnonces(ENV, "confirmer_action", { slug: "cologny-villa" }, e), /supprimée/);
  assert.equal(requetes.filter((q) => q.methode === "DELETE").length, 1);
  assert.equal(e.aConfirmer, null);
  await assert.rejects(outilAnnonces(ENV, "confirmer_action", { slug: "cologny-villa" }, e), /aucun geste préparé/);
});

test("retirer du site, c'est masquer : en deux temps aussi, et sans rien supprimer", async () => {
  const requetes = reseau();
  const e = etat({ tour: 2 });
  assert.match(await outilAnnonces(ENV, "masquer_annonce", { slug: "cologny-villa", masquer: true }, e), /À confirmer \(masquer\).*reste dans la gestion/);
  await assert.rejects(outilAnnonces(ENV, "confirmer_action", { slug: "cologny-villa" }, e), /pas encore confirmé/);
  e.tour = 3;
  assert.match(await outilAnnonces(ENV, "confirmer_action", { slug: "cologny-villa" }, e), /masquée/);
  const put = requetes.find((q) => q.methode === "PUT");
  assert.ok(put.url.endsWith("/annonces/cologny-villa/visibilite"));
  assert.deepEqual(JSON.parse(put.corps), { masquee: true });
  assert.ok(!requetes.some((q) => q.methode === "DELETE"));
  // Déjà sur le site : rien à afficher, rien en attente.
  assert.match(await outilAnnonces(ENV, "masquer_annonce", { slug: "cologny-villa", masquer: false }, e), /déjà sur le site/);
  assert.equal(e.aConfirmer, null);
});

test("les consignes : cacher, c'est masquer ; verrouiller, jamais ; supprimer seulement sur demande explicite", () => {
  assert.match(CONSIGNES_ANNONCES, /Cacher une annonce[^\n]*masquer_annonce/);
  // « verrouiller » appartient au mot de passe (acces_annonce), jamais au cadenas du site.
  const masquer = CONSIGNES_ANNONCES.split("\n").find((l) => l.startsWith("- Cacher une annonce"));
  assert.ok(!/verrouille-la/i.test(masquer));
  assert.match(masquer, /« Verrouiller » et « déverrouiller » ne veulent jamais dire cacher[^\n]*acces_annonce/);
  assert.match(CONSIGNES_ANNONCES, /supprime-la définitivement/);
  assert.match(CONSIGNES_ANNONCES, /toujours après confirmation/);
});

test("les photos reçues partent en un seul envoi multipart vers la gestion", async () => {
  const requetes = reseau();
  const e = etat({ medias: [
    { n: 1, id: "media-1", genre: "image", type: "image/jpeg" },
    { n: 2, id: "media-2", genre: "image", type: "image/jpeg" },
    { n: 3, id: "media-3", genre: "document", type: "application/pdf", nom: "plans.pdf" },
  ] });
  const r = await outilAnnonces(ENV, "ajouter_photos", { slug: "cologny-villa", medias: [2, 1] }, e);
  const envoi = requetes.find((q) => q.url.endsWith("/photos"));
  assert.ok(envoi.corps instanceof FormData);
  assert.equal(envoi.corps.getAll("fichier").length, 2);
  assert.equal(envoi.entetes["content-type"], undefined, "le multipart pose lui-même son type");
  assert.equal(requetes.filter((q) => q.url.startsWith("https://lookaside")).every((q) => q.entetes.authorization === "Bearer jeton-meta"), true);
  assert.match(r, /2 photo\(s\) ajoutée\(s\) ; l'annonce en a 14/);
  assert.deepEqual(e.medias.map((m) => m.range ?? null), ["cologny-villa", "cologny-villa", null]);
  assert.match(contexteAnnonces(e, new Date(), () => "mardi"), /pas encore rangés : 3 \(plans\.pdf\)/);
  await assert.rejects(outilAnnonces(ENV, "ajouter_photos", { slug: "cologny-villa", medias: [3] }, e), /pas tous des photos/);
  await assert.rejects(outilAnnonces(ENV, "ajouter_photos", { slug: "cologny-villa", medias: [9] }, e), /inconnu/);
});

test("un PDF part avec ses deux titres et son nom d'origine", async () => {
  const requetes = reseau();
  const e = etat({ medias: [{ n: 1, id: "media-1", genre: "document", type: "application/pdf", nom: "Plaquette.pdf" }, { n: 2, id: "media-2", genre: "image", type: "image/jpeg" }] });
  await outilAnnonces(ENV, "ajouter_document", { slug: "cologny-villa", media: 1, titre: "Plaquette", titre_en: "Brochure" }, e);
  const envoi = requetes.find((q) => q.url.includes("/documents?"));
  const q = new URL(envoi.url).searchParams;
  assert.deepEqual([q.get("titre"), q.get("titre_en"), q.get("nom")], ["Plaquette", "Brochure", "Plaquette.pdf"]);
  assert.equal(envoi.entetes["content-type"], "application/pdf");
  await assert.rejects(outilAnnonces(ENV, "ajouter_document", { slug: "cologny-villa", media: 2, titre: "x", titre_en: "x" }, e), /pas un PDF/);
});

test("une erreur de la gestion revient telle quelle à Alix", async () => {
  reseau();
  await assert.rejects(outilAnnonces(ENV, "voir_annonce", { slug: "inconnue" }, etat()), /Annonce introuvable/);
});

test("photos et documents reçus gardent leur identifiant chez Meta", () => {
  const messages = lireEntrants({
    object: "whatsapp_business_account",
    entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "N" }, messages: [
      { from: "41791112233", id: "a", type: "image", image: { id: "img-1", mime_type: "image/jpeg", caption: "Salon" } },
      { from: "41791112233", id: "b", type: "document", document: { id: "doc-1", mime_type: "application/pdf", filename: "plans.pdf" } },
      { from: "41791112233", id: "c", type: "text", text: { body: "Bonjour" } },
    ] } }] }],
  }, "N");
  assert.deepEqual(messages[0].media, { id: "img-1", genre: "image", type: "image/jpeg" });
  assert.equal(messages[0].texte, "Salon");
  assert.deepEqual(messages[1].media, { id: "doc-1", genre: "document", type: "application/pdf", nom: "plans.pdf" });
  assert.equal(messages[2].media, undefined);
  assert.equal(decrireMedia({ n: 4, genre: "document", type: "application/pdf", nom: "plans.pdf" }), "[PDF reçu : média 4, « plans.pdf »]");
});

test("les outils des courtiers ont des noms distincts de ceux du support", () => {
  const noms = OUTILS_ANNONCES.map((o) => o.name);
  assert.deepEqual(noms, ["lister_annonces", "voir_annonce", "modifier_annonce", "preparer_annonce", "creer_annonce", "reecrire_annonce", "masquer_annonce", "supprimer_annonce", "confirmer_action", "ajouter_photos", "fiche_pdf", "ajouter_document", "photos_du_pdf", "message_client", "envoyer_a_un_contact", "couverture_photo", "ordonner_photos", "retirer_photos", "acces_annonce", "mot_de_passe_site", "porte_dubai", "porte_marbella", "envoyer_mot_de_passe", "ajouter_video", "envoyer_video", "retirer_video", "montrer_biens", "formulaire_annonce"]);
});
