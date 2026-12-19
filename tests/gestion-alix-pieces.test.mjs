// Alix en panneau, lot 4, tâche 3 : les pièces du panneau (gestion/alix-pieces.mjs). Le compte de la liste dépose un PDF
// ou une photo ; la gestion le range dans R2 sous alix/, préfixe qu'aucune route publique ne sert, et en garde la ligne
// dans alix_pieces. Alix ne lit un dépôt que pour un compte dont le panneau est ouvert.
//
// Les comptes sont des comptes d'essai (gregory-lyonnet, julien-essai), aux adresses en .test ; les fichiers sont
// fabriqués ici, quelques octets de forme connue.
//
// Usage : node tests/gestion-alix-pieces.test.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const { CLE_COMPTES } = await import(pathToFileURL(path.join(SITE, "gestion", "alix-panneau.mjs")));
const { gestion, signer, fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { POIDS_DOCUMENT, POIDS_PHOTO } = await import(pathToFileURL(path.join(SITE, "gestion", "annonces.mjs")));
const pieces = await import(pathToFileURL(path.join(SITE, "gestion", "alix-pieces.mjs")));
const { lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));
const { fauxD1, fauxGithub, fauxR2, siteDeTest } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

let reussis = 0;
const echecs = [];
function cas(nom, ok, detail = "") {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}${ok || !detail ? "" : ` (${detail})`}`);
}

// ── L'environnement ─────────────────────────────────────────────

const SECRET = "s".repeat(40);
const CLE_ALIX = "a".repeat(40);
const GREG = "gregory-lyonnet";
const JULIEN = "julien-essai";
const hash = await fabriquerHash("mot-de-passe-de-test");
const COMPTES = [
  { courtier: GREG, email: "greg@essai.test", role: "admin", hash },
  { courtier: JULIEN, email: "julien@essai.test", role: "admin", hash },
];
const R2 = fauxR2();
const db = await fauxD1();
fauxGithub(RACINE);
const MODULES_ALLUMES = lireClient("fourseasons").modules;
const MODULES_ETEINTS = MODULES_ALLUMES.filter((m) => m !== "alix-panneau");
const envDe = () => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: SECRET, GESTION_GITHUB_TOKEN: "jeton", PHOTOS: R2, RECHERCHES: db,
  GESTION_ALIX_CLE: CLE_ALIX, GESTION_ALIX_COMPTES: "greg@essai.test,julien@essai.test",
  ASSETS: { fetch: async () => new Response("absent", { status: 404 }) },
});
const ENV = envDe();
const liste = (comptes) => R2.put(CLE_COMPTES, JSON.stringify({ comptes }));
await liste([JULIEN]);
const cookie = async (courtier) => `mp_gestion=${await signer({ c: courtier, exp: Math.floor(Date.now() / 1000) + 600 }, SECRET)}`;
const parCookie = async (courtier = JULIEN) => ({ Cookie: await cookie(courtier), Origin: "https://gestion.essai.test", "Content-Type": "application/octet-stream" });
const parAlix = (email = "julien@essai.test") => ({ Authorization: `Bearer ${CLE_ALIX}`, "X-Gestion-Compte": email });

/** Une requête à la gestion : {status, corps, octets, json, entetes, cookie}. */
async function appel(methode, chemin, { entetes, corps, modules = MODULES_ALLUMES, duplex } = {}) {
  const r = await gestion(new Request("https://gestion.essai.test" + chemin, {
    method: methode, headers: entetes ?? await parCookie(), body: corps, ...(duplex ? { duplex } : {}),
  }), ENV, { modules });
  const octets = new Uint8Array(await r.arrayBuffer());
  const corpsTexte = new TextDecoder().decode(octets);
  let lu = null;
  try { lu = JSON.parse(corpsTexte); } catch {}
  return { status: r.status, corps: corpsTexte, octets, json: lu, entetes: r.headers, cookie: r.headers.has("Set-Cookie") };
}
// Le nom d'origine part dans l'en-tête X-Nom-Fichier, encodé comme le panneau l'encode (encodeURIComponent).
const deposer = async (octets, nom, options = {}) => appel("POST", "/api/gestion/alix/pieces", {
  corps: octets, ...options, entetes: { ...(options.entetes ?? await parCookie()), "X-Nom-Fichier": encodeURIComponent(nom) },
});
const lirePiece = async (id, options = {}) => appel("GET", `/api/gestion/alix/pieces/${id}`, options);

// Des fichiers de forme connue : l'en-tête qui les fait reconnaître, puis du remplissage.
const enc = (t) => new TextEncoder().encode(t);
function fichier(entete, taille) {
  const o = new Uint8Array(taille);
  o.set(entete.slice(0, taille));
  for (let i = entete.length; i < taille; i++) o[i] = 32 + (i % 90);
  return o;
}
const PDF = (taille = 2048) => fichier(enc("%PDF-1.7\n%essai\n"), taille);
const JPEG = (taille = 1024) => fichier(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]), taille);
const PNG = (taille = 1024) => fichier(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), taille);
const WEBP = (taille = 1024) => fichier(enc("RIFF\0\0\0\0WEBPVP8 "), taille);
const HTML = () => enc("<!doctype html><html><body><script>alert(1)</script></body></html>");
const DOCX = () => fichier(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0]), 512);
const HEIC = () => fichier(new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]), 512);

const egal = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const clesAlix = () => [...R2.objets.keys()].filter((k) => k.startsWith("alix/")).sort();
function lignes() {
  try {
    return db.sqlite.prepare("SELECT * FROM alix_pieces ORDER BY rowid").all();
  } catch {
    return [];
  }
}
const ligne = (id) => lignes().find((l) => l.id === id);
const MO = (n) => Math.round(n / 1048576);

// ── Déposer un PDF ──────────────────────────────────────────────

console.log("Déposer un PDF");
const pdf = PDF();
const depot = await deposer(pdf, "Plaquette essai.pdf");
const p = depot.json?.piece;
cas("depot_pdf : 201 {piece: {id, nom, type, taille, genre}}", depot.status === 201 && /^p[0-9a-f]{24}$/.test(p?.id ?? "")
  && p.nom === "Plaquette essai.pdf" && p.type === "application/pdf" && p.taille === pdf.length && p.genre === "document"
  && Object.keys(p).sort().join() === "genre,id,nom,taille,type", depot.corps);
const cleR2 = `alix/depots/${JULIEN}/${p?.id}.pdf`;
cas("…rangé dans R2 sous alix/depots/<courtier>/<id>.pdf, mêmes octets, son type", R2.objets.has(cleR2)
  && egal(R2.objets.get(cleR2).octets, pdf) && R2.objets.get(cleR2).type === "application/pdf", JSON.stringify(clesAlix()));
const l = ligne(p?.id);
cas("…une ligne dans alix_pieces : le compte, origine depot, sans message", l && l.compte === JULIEN && l.origine === "depot" && l.message === null
  && l.genre === "document" && l.nom === "Plaquette essai.pdf" && l.type === "application/pdf" && l.taille === pdf.length && l.legende === null
  && l.lien === null && Math.abs(l.quand - Date.now()) < 60000, JSON.stringify(l));
const vu = await lirePiece(p?.id);
cas("…relu : les octets, son type, inline, no-store, nosniff", vu.status === 200 && egal(vu.octets, pdf)
  && vu.entetes.get("content-type") === "application/pdf" && /^inline; filename="Plaquette essai\.pdf"/.test(vu.entetes.get("content-disposition") || "")
  && vu.entetes.get("cache-control") === "no-store" && vu.entetes.get("x-content-type-options") === "nosniff",
  `${vu.status} ${vu.entetes.get("content-disposition")} ${vu.entetes.get("cache-control")}`);
cas("…un PDF : Cross-Origin-Resource-Policy same-origin, sans sandbox (Chrome ne l'afficherait plus)",
  vu.entetes.get("cross-origin-resource-policy") === "same-origin" && !/sandbox/.test(vu.entetes.get("content-security-policy") || ""),
  `${vu.entetes.get("cross-origin-resource-policy")} / ${vu.entetes.get("content-security-policy")}`);
const juste = await deposer(PDF(POIDS_DOCUMENT), "Juste.pdf");
cas(`…un PDF de ${MO(POIDS_DOCUMENT)} Mo tout juste : accepté`, juste.status === 201 && juste.json.piece.taille === POIDS_DOCUMENT, `${juste.status}`);
if (juste.json?.piece) await R2.delete(`alix/depots/${JULIEN}/${juste.json.piece.id}.pdf`);

// ── Déposer une photo ───────────────────────────────────────────

console.log("\nDéposer une photo");
for (const [nom, octets, type, ext] of [["Salon.jpg", JPEG(), "image/jpeg", "jpg"], ["Plan.png", PNG(), "image/png", "png"], ["Vue.webp", WEBP(), "image/webp", "webp"]]) {
  const r = await deposer(octets, nom);
  const piece = r.json?.piece;
  cas(`depot_photo : ${type}, genre image, rangée en .${ext}`, r.status === 201 && piece?.type === type && piece.genre === "image"
    && egal(R2.objets.get(`alix/depots/${JULIEN}/${piece.id}.${ext}`)?.octets ?? [], octets) && ligne(piece.id)?.genre === "image", r.corps);
}
{
  const avant = { cles: clesAlix(), lignes: lignes().length };
  const r = await deposer(JPEG(POIDS_PHOTO + 1), "Trop.jpg");
  cas(`…une photo de ${MO(POIDS_PHOTO)} Mo + 1 octet : 413, « ${MO(POIDS_PHOTO)} Mo au plus », rien dans R2 ni D1`,
    r.status === 413 && r.json?.erreur === `Fichier trop lourd : ${MO(POIDS_PHOTO)} Mo au plus.`
    && JSON.stringify(clesAlix()) === JSON.stringify(avant.cles) && lignes().length === avant.lignes, r.corps);
  const pile = await deposer(JPEG(POIDS_PHOTO), "Pile.jpg");
  cas(`…une photo de ${MO(POIDS_PHOTO)} Mo tout juste : acceptée`, pile.status === 201, `${pile.status}`);
  if (pile.json?.piece) await R2.delete(`alix/depots/${JULIEN}/${pile.json.piece.id}.jpg`);
}

// ── Trop lourd ──────────────────────────────────────────────────

console.log("\nTrop lourd");
{
  const avant = { cles: clesAlix(), lignes: lignes().length };
  const r = await deposer(PDF(POIDS_DOCUMENT + 1), "Trop.pdf");
  cas(`depot_trop_lourd : ${MO(POIDS_DOCUMENT)} Mo + 1 octet : 413, le message de pieces.mjs, rien dans R2 ni D1`,
    r.status === 413 && r.json?.erreur === `Fichier trop lourd : ${MO(POIDS_DOCUMENT)} Mo au plus.`
    && JSON.stringify(clesAlix()) === JSON.stringify(avant.cles) && lignes().length === avant.lignes, r.corps);

  // Un flux sans fin : la gestion s'arrête à la borne, sans tout lire.
  const MORCEAU = 64 * 1024;
  let tires = 0;
  let annule = false;
  const flux = new ReadableStream({
    pull(c) {
      const m = tires === 0 ? PDF(MORCEAU) : new Uint8Array(MORCEAU);
      tires += m.length;
      c.enqueue(m);
    },
    cancel() { annule = true; },
  }, { highWaterMark: 0 });
  const sansFin = await deposer(flux, "Sans fin.pdf", { duplex: "half" });
  cas("…un flux sans fin : 413, lu jusqu'à la borne et pas au-delà, puis coupé", sansFin.status === 413 && tires <= POIDS_DOCUMENT + 2 * MORCEAU && annule
    && JSON.stringify(clesAlix()) === JSON.stringify(avant.cles), `${sansFin.status}, ${tires} octets tirés, annulé ${annule}`);
}

// ── Type refusé ─────────────────────────────────────────────────

console.log("\nType refusé");
{
  const avant = { cles: clesAlix(), lignes: lignes().length };
  const html = await deposer(HTML(), "Plaquette.pdf");
  cas("type_refuse : du HTML nommé .pdf : 415, le message de pieces.mjs", html.status === 415 && html.json?.erreur === "Ce type de fichier n'est pas accepté.", html.corps);
  const autres = [await deposer(DOCX(), "Contrat.docx"), await deposer(HEIC(), "Photo.heic")];
  cas("…un Word, une photo HEIC : 415", autres.every((r) => r.status === 415), autres.map((r) => r.status).join());
  const vide = await deposer(new Uint8Array(0), "Vide.pdf");
  cas("…un fichier vide : 400 « Fichier vide. »", vide.status === 400 && vide.json?.erreur === "Fichier vide.", vide.corps);
  cas("…rien dans R2 ni D1", JSON.stringify(clesAlix()) === JSON.stringify(avant.cles) && lignes().length === avant.lignes);
}

// ── Une pièce d'un autre compte ─────────────────────────────────

console.log("\nUne pièce d'un autre compte");
{
  await liste([JULIEN, GREG]);
  const deGreg = await lirePiece(p.id, { entetes: await parCookie(GREG) });
  const inconnue = await lirePiece("p" + "0".repeat(24), { entetes: await parCookie(GREG) });
  const horsForme = await lirePiece("..%2F..%2Facces%2Falix-panneau-comptes.json");
  cas("autre_compte_404 : le compte de Greg, listé, sur la pièce de Julien : 404, comme une pièce inconnue",
    deGreg.status === 404 && deGreg.corps === inconnue.corps && inconnue.status === 404 && !egal(deGreg.octets, pdf), deGreg.corps);
  cas("…un identifiant hors forme : 404", horsForme.status === 404, `${horsForme.status}`);
  await liste([JULIEN]);
}

// ── Télécharger ─────────────────────────────────────────────────

console.log("\nTélécharger");
{
  const t = await lirePiece(`${p.id}?telecharger=1`);
  const d = t.entetes.get("content-disposition") || "";
  cas("telecharger : en pièce jointe, le nom d'origine, no-store, nosniff", t.status === 200 && egal(t.octets, pdf)
    && d.startsWith('attachment; filename="Plaquette essai.pdf"') && d.includes("filename*=UTF-8''Plaquette%20essai.pdf")
    && t.entetes.get("cache-control") === "no-store" && t.entetes.get("x-content-type-options") === "nosniff"
    && t.entetes.get("content-type") === "application/pdf", d);
  const sale = await deposer(PDF(), 'C:\\Dossier\\Plan "rez"\r\nX.pdf');
  const s = await lirePiece(`${sale.json?.piece?.id}?telecharger=1`);
  const ds = s.entetes.get("content-disposition") || "";
  cas("…un nom avec dossier, guillemets et retour à la ligne : nom propre, ni guillemet ni saut dans l'en-tête",
    sale.status === 201 && sale.json.piece.nom === "Plan rez X.pdf" && ds.startsWith('attachment; filename="Plan rez X.pdf"') && !/[\r\n]/.test(ds),
    `${sale.json?.piece?.nom} / ${ds}`);
  const accents = await deposer(JPEG(), "Séjour été.jpg");
  const da = (await lirePiece(`${accents.json?.piece?.id}?telecharger=1`)).entetes.get("content-disposition") || "";
  cas("…un nom accentué : ASCII dans filename, UTF-8 dans filename*", da.startsWith('attachment; filename="Sejour ete.jpg"')
    && da.includes("filename*=UTF-8''S%C3%A9jour%20%C3%A9t%C3%A9.jpg"), da);
  const sansNom = await deposer(PDF(), "");
  cas("…sans nom : « Document.pdf »", sansNom.status === 201 && sansNom.json.piece.nom === "Document.pdf", sansNom.corps);
}

// ── Alix lit le dépôt ───────────────────────────────────────────

console.log("\nAlix lit le dépôt");
{
  const a = await lirePiece(p.id, { entetes: parAlix() });
  cas("alix_lit_le_depot : le compte au panneau ouvert : les octets", a.status === 200 && egal(a.octets, pdf)
    && a.entetes.get("content-type") === "application/pdf" && a.entetes.get("cache-control") === "no-store" && !a.cookie, `${a.status}`);
  const autreCompte = await lirePiece(p.id, { entetes: parAlix("greg@essai.test") });
  await liste([JULIEN, GREG]);
  const autreCompteListe = await lirePiece(p.id, { entetes: parAlix("greg@essai.test") });
  await liste([JULIEN]);
  cas("…au nom d'un autre compte, listé ou non : 404", autreCompte.status === 404 && autreCompteListe.status === 404, `${autreCompte.status} ${autreCompteListe.status}`);

  // Une pièce d'Alix (une fiche composée pendant un tour) : l'admin la lit, Alix non.
  const fiche = PDF(4096);
  const deAlix = await pieces.rangerPieceDAlix(ENV, JULIEN, { message: "m12", genre: "document", nom: "Fiche essai.pdf", type: "application/pdf", octets: fiche });
  const parAdmin = await lirePiece(deAlix.id);
  const parElle = await lirePiece(deAlix.id, { entetes: parAlix() });
  cas("…une pièce d'origine alix : l'admin la lit, Alix reçoit 404", parAdmin.status === 200 && egal(parAdmin.octets, fiche) && parElle.status === 404,
    `${parAdmin.status} ${parElle.status}`);

  const poste = await deposer(PDF(), "Par Alix.pdf", { entetes: { ...parAlix(), "Content-Type": "application/octet-stream" } });
  const conversation = await appel("GET", "/api/gestion/alix/conversation", { entetes: parAlix() });
  cas("…Alix en POST sur /alix/pieces : 404 ; les autres routes du module lui restent fermées",
    poste.status === 404 && poste.json?.erreur === "Introuvable." && conversation.status === 404, `${poste.status} ${conversation.status}`);

  const eteint = await lirePiece(p.id, { entetes: parAlix(), modules: MODULES_ETEINTS });
  await liste([]);
  const horsListe = await lirePiece(p.id, { entetes: parAlix() });
  await liste([JULIEN]);
  cas("…le compte hors liste ou le module éteint : 404 « Introuvable. », pareil", horsListe.status === 404 && eteint.status === 404
    && horsListe.corps === eteint.corps && JSON.parse(eteint.corps).erreur === "Introuvable.", `${horsListe.status} ${eteint.status}`);
}

// ── Les pièces d'Alix, pour la tâche 4 ──────────────────────────

console.log("\nLes pièces d'Alix");
{
  const image = JPEG(2048);
  const photo = await pieces.rangerPieceDAlix(ENV, JULIEN, { message: "m20", genre: "image", nom: "Photo 1.jpg", type: "image/jpeg", legende: "Le salon", octets: image });
  const lien = await pieces.rangerPieceDAlix(ENV, JULIEN, { message: "m20", genre: "lien", nom: "Visite.mp4", type: "video/mp4", lien: "https://videos.essai.test/v1" });
  cas("rangerPieceDAlix : une image sous alix/pieces/<courtier>/<id>.jpg ; un lien, jamais dans R2",
    /^p[0-9a-f]{24}$/.test(photo.id) && egal(R2.objets.get(`alix/pieces/${JULIEN}/${photo.id}.jpg`)?.octets ?? [], image)
    && photo.genre === "image" && photo.taille === image.length && lien.genre === "lien" && !clesAlix().some((k) => k.includes(lien.id))
    && ligne(lien.id)?.lien === "https://videos.essai.test/v1" && ligne(photo.id)?.origine === "alix" && ligne(photo.id)?.legende === "Le salon",
    JSON.stringify([photo, lien]));
  let refus = 0;
  for (const mauvais of [{ genre: "document", nom: "x.html", type: "text/html", octets: HTML() }, { genre: "lien", nom: "x", type: "video/mp4", lien: "javascript:alert(1)" },
    { genre: "image", nom: "x.jpg", type: "image/jpeg", octets: JPEG(POIDS_PHOTO + 1) }]) {
    try { await pieces.rangerPieceDAlix(ENV, JULIEN, { message: "m21", ...mauvais }); } catch { refus++; }
  }
  cas("…un type hors liste, un lien qui n'est pas https, une photo trop lourde : refusés", refus === 3, `${refus} refus`);

  const d1 = await deposer(PDF(), "Annexe.pdf");
  const d2 = await deposer(PNG(), "Plan.png");
  const lies = await pieces.lierPieces(ENV, JULIEN, [d1.json.piece.id, d2.json.piece.id, p.id], "m19");
  const deGreg = await pieces.lierPieces(ENV, GREG, [d1.json.piece.id], "m99");
  const encore = await pieces.lierPieces(ENV, JULIEN, [d1.json.piece.id], "m30");
  cas("lierPieces : les dépôts du compte rattachés au message ; ni ceux d'un autre compte, ni deux fois",
    lies === 3 && deGreg === 0 && encore === 0 && ligne(d1.json.piece.id).message === "m19", `${lies} ${deGreg} ${encore}`);
  const parMessage = await pieces.piecesDesMessages(ENV, JULIEN, ["m19", "m20", "m12", "inconnu"]);
  const deGregMap = await pieces.piecesDesMessages(ENV, GREG, ["m19", "m20"]);
  cas("piecesDesMessages : par message, dans l'ordre ; rien pour un autre compte", parMessage.get("m19")?.length === 3
    && parMessage.get("m20")?.map((x) => x.genre).join() === "image,lien" && parMessage.get("m20")[1].lien === "https://videos.essai.test/v1"
    && parMessage.get("m12")?.[0]?.nom === "Fiche essai.pdf" && !parMessage.has("inconnu") && deGregMap.size === 0,
    JSON.stringify([...parMessage.entries()]));
  const deposes = await pieces.depotsDuCompte(ENV, JULIEN, [d2.json.piece.id, "p" + "f".repeat(24), photo.id]);
  cas("depotsDuCompte : les seuls dépôts de ce compte", deposes.length === 1 && deposes[0].id === d2.json.piece.id && deposes[0].type === "image/png",
    JSON.stringify(deposes));
}

// ── Le compte de Greg ne voit rien ──────────────────────────────

console.log("\nLe compte de Greg ne voit rien");
{
  await liste([JULIEN]);
  const avant = { cles: clesAlix(), lignes: lignes().length };
  const requetes = [
    ["POST", `/api/gestion/alix/pieces?nom=${encodeURIComponent("Essai.pdf")}`, PDF()],
    ["POST", "/api/gestion/alix/pieces?nom=x.jpg", JPEG(POIDS_PHOTO + 1)],
    ["GET", `/api/gestion/alix/pieces/${p.id}`],
    ["GET", `/api/gestion/alix/pieces/${p.id}?telecharger=1`],
    ["GET", "/api/gestion/alix/pieces"],
    ["GET", "/api/gestion/alix/conversation/tour?tour=0123456789abcdef0123456789abcdef"],
    ["POST", "/api/gestion/alix/conversation/arreter", enc("{}")],
    ["GET", "/api/gestion/fiches"],
  ];
  let tout = true;
  for (const [methode, chemin, corps] of requetes) {
    const e = await appel(methode, chemin, { entetes: await parCookie(GREG), corps, modules: MODULES_ETEINTS });
    const a = await appel(methode, chemin, { entetes: await parCookie(GREG), corps, modules: MODULES_ALLUMES });
    const attendu = chemin === "/api/gestion/fiches" ? 200 : 404;
    if (e.status !== a.status || e.corps !== a.corps || e.cookie !== a.cookie || a.status !== attendu) {
      tout = false;
      console.log(`    ${methode} ${chemin} : éteint ${e.status}, allumé ${a.status}${e.corps === a.corps ? "" : ", corps différent"}`);
    }
  }
  cas("greg_ne_voit_rien : POST et GET des pièces, tour, arrêter : 404 comme module éteint ; /fiches identique", tout);
  cas("…rien d'écrit dans R2 ni D1", JSON.stringify(clesAlix()) === JSON.stringify(avant.cles) && lignes().length === avant.lignes);
  const julienTour = await appel("GET", "/api/gestion/alix/conversation/tour?tour=0123456789abcdef0123456789abcdef");
  // Tâche 4 : la route existe ; sans socle réglé, 503 comme la conversation (la relecture est essayée dans
  // tests/gestion-alix-conversation.test.mjs).
  cas("…pour le compte de la liste, la relecture du tour passe la garde : 503 sans socle", julienTour.status === 503, `${julienTour.status}`);
}

// ── Lot 4, correctifs du 19.12.2026 ─────────────────────────────

console.log("\nCorrectifs du lot 4");
{
  // Une image : ni script ni ressource étrangère, même ouverte seule dans un onglet.
  const photo = await deposer(JPEG(), "Salon essai.jpg");
  const vue = await lirePiece(photo.json?.piece?.id);
  cas("piece_image_csp : une image : CSP default-src 'none'; img-src 'self'; sandbox, et CORP same-origin",
    vue.status === 200 && vue.entetes.get("content-security-policy") === "default-src 'none'; img-src 'self'; sandbox"
    && vue.entetes.get("cross-origin-resource-policy") === "same-origin", `${vue.entetes.get("content-security-policy")}`);

  // Le nom par l'en-tête X-Nom-Fichier : accents, point d'interrogation, esperluette passent ; ?nom= est encore lu une version.
  const bizarre = await deposer(PDF(), "Séjour & été ?.pdf");
  const ancien = await appel("POST", `/api/gestion/alix/pieces?nom=${encodeURIComponent("Ancien essai.pdf")}`, { corps: PDF() });
  const lesDeux = await appel("POST", `/api/gestion/alix/pieces?nom=${encodeURIComponent("Adresse.pdf")}`, {
    corps: PDF(), entetes: { ...(await parCookie()), "X-Nom-Fichier": encodeURIComponent("En-tete.pdf") },
  });
  const casse = await appel("POST", "/api/gestion/alix/pieces", { corps: PDF(), entetes: { ...(await parCookie()), "X-Nom-Fichier": "%E0%A4%A" } });
  cas("nom_en_tete : X-Nom-Fichier décodé ; ?nom= encore lu ; l'en-tête l'emporte ; mal encodé : « Document.pdf »",
    bizarre.json?.piece?.nom === "Séjour & été ?.pdf" && ancien.json?.piece?.nom === "Ancien essai.pdf" && lesDeux.json?.piece?.nom === "En-tete.pdf"
    && casse.status === 201 && casse.json?.piece?.nom === "Document.pdf", [bizarre, ancien, lesDeux, casse].map((x) => x.json?.piece?.nom ?? x.corps).join(" | "));

  // Rangé dans R2 sans copie assemblée : un Blob (ou un flux), de la bonne taille.
  const put = R2.put;
  const ranges = [];
  R2.put = async (cle, octets, options) => { ranges.push({ cle, blob: octets instanceof Blob, flux: !!octets?.getReader, taille: octets?.size ?? octets?.length }); return put.call(R2, cle, octets, options); };
  const gros = PDF(300000);
  const g = await deposer(gros, "Gros essai.pdf");
  R2.put = put;
  const rangee = ranges.find((x) => x.cle.endsWith(`${g.json?.piece?.id}.pdf`));
  cas("depot_sans_copie : la pièce part à R2 en Blob ou en flux, pas en Uint8Array assemblé ; mêmes octets",
    g.status === 201 && rangee && (rangee.blob || rangee.flux) && egal(R2.objets.get(rangee.cle).octets, gros), JSON.stringify(rangee));

  // Les dépôts orphelins (sans message, de plus de 24 heures) : effacés de R2 et de D1 au dépôt suivant du même compte,
  // cinq au plus par passage ; ni ceux d'un message, ni les récents, ni ceux d'un autre compte.
  const vieux = Date.now() - 25 * 3600000;
  const ins = db.sqlite.prepare("INSERT INTO alix_pieces (id, compte, origine, message, genre, nom, type, taille, legende, lien, quand) VALUES (?, ?, 'depot', ?, 'document', 'Orphelin.pdf', 'application/pdf', 10, NULL, NULL, ?)");
  const fabrique = async (id, compte, message, quand) => { ins.run(id, compte, message, quand); await R2.put(`alix/depots/${compte}/${id}.pdf`, PDF(64), { httpMetadata: { contentType: "application/pdf" } }); };
  const orphelins = Array.from({ length: 7 }, (_, i) => "p" + "e".repeat(23) + i);
  for (const [i, id] of orphelins.entries()) await fabrique(id, JULIEN, null, vieux - i * 1000);
  const lie = "p" + "f".repeat(23) + "1", recent = "p" + "f".repeat(23) + "2", deGreg = "p" + "f".repeat(23) + "3";
  await fabrique(lie, JULIEN, "m77", vieux);
  await fabrique(recent, JULIEN, null, Date.now() - 3600000);
  await fabrique(deGreg, GREG, null, vieux);
  const reste = (id, compte = JULIEN) => !!ligne(id) && R2.objets.has(`alix/depots/${compte}/${id}.pdf`);
  const parti = (id, compte = JULIEN) => !ligne(id) && !R2.objets.has(`alix/depots/${compte}/${id}.pdf`);
  await deposer(PDF(), "Suivant 1.pdf");
  const apres1 = orphelins.filter((id) => parti(id)).length;
  await deposer(PDF(), "Suivant 2.pdf");
  cas("orphelins_purges : cinq au plus par dépôt, effacés de R2 et de D1, puis le reste au dépôt suivant", apres1 === 5 && orphelins.every((id) => parti(id)), `${apres1}`);
  cas("…ni un dépôt rattaché à un message, ni un récent, ni celui d'un autre compte", reste(lie) && reste(recent) && reste(deGreg, GREG));
}

// ── Le préfixe n'est jamais public ──────────────────────────────

console.log("\nLe préfixe n'est jamais public");
{
  const dossier = siteDeTest(SITE);
  const worker = (await import(pathToFileURL(path.join(dossier, "_worker.js")))).default;
  const env = {
    MYPROPERTIES_ACCES: "preversion-de-test", PHOTOS: R2,
    ASSETS: { fetch: (r) => (/^\/(en\/)?(images|documents|videos)\//.test(new URL(r.url).pathname) ? new Response("introuvable", { status: 404 })
      : new Response(`CONTENU:${new URL(r.url).pathname}`, { headers: { "Content-Type": "text/html" } })) },
  };
  const requete = (chemin, options = {}) => new Request("https://fspgeneva.com" + chemin, options);
  const entree = await worker.fetch(requete("/__acces", { method: "POST", body: new URLSearchParams({ pass: "preversion-de-test", path: "/" }) }), env, { waitUntil() {} });
  const COOKIE_SITE = (entree.headers.get("Set-Cookie") || "").split(";")[0];
  const lire = async (chemin) => {
    const r = await worker.fetch(requete(chemin, { headers: { Cookie: COOKIE_SITE } }), env, { waitUntil() {} });
    return { status: r.status, octets: new Uint8Array(await r.arrayBuffer()) };
  };
  // Le témoin : une photo de R2 à la racine se sert bien, la porte du site est donc franchie.
  await R2.put("temoin-essai-01.jpg", JPEG(), { httpMetadata: { contentType: "image/jpeg" } });
  const temoin = await lire("/images/temoin-essai-01.jpg");
  const cle = `alix/depots/${JULIEN}/${p.id}.pdf`;
  const chemins = [];
  for (const prefixe of ["/images/", "/documents/", "/videos/", "/en/images/", "/gestion/images/"]) {
    chemins.push(prefixe + cle, prefixe + encodeURIComponent(cle), prefixe + "..%2F" + encodeURIComponent(cle));
  }
  const vus = [];
  for (const chemin of chemins) {
    const r = await lire(chemin);
    if (r.status === 200 || egal(r.octets, pdf)) vus.push(`${chemin} ${r.status}`);
  }
  cas("prefixe_jamais_public : le témoin se sert ; aucune adresse du site ne rend une pièce sous alix/", temoin.status === 200 && vus.length === 0,
    `témoin ${temoin.status} ; ${vus.join(" ; ")}`);
  await R2.delete("temoin-essai-01.jpg");
  fs.rmSync(dossier, { recursive: true, force: true });
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
