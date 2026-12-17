// Le fichier des annonces en lignes D1 : découpé, puis rendu à l'octet près.
//
// Garde trois choses : l'identité du texte (sinon chaque écriture ferait un commit de
// bruit), la forme des lignes (une par annonce, un résumé sans les textes longs) et la
// préparation des tables (rejouable, compteur de version à « 0 »).
//
// Usage : node tests/annonces-d1.test.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { decouper, assembler, resumeDe, siteDe, preparer, chargerD1, lireD1, ecrireD1 } = await import(
  pathToFileURL(path.join(RACINE, "templates", "myproperties", "gestion", "annonces-d1.mjs"))
);
const { versJson, CHEMIN_DONNEES, CHEMIN_R2 } = await import(pathToFileURL(path.join(RACINE, "templates", "myproperties", "gestion", "depot.mjs")));
const { fauxD1 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const SITES = [
  { cle: "marbella", localites: ["marbella"] },
  { cle: "dubai", localites: ["dubai"] },
  { cle: "geneve", localites: null },
];

let echecs = 0;
function cas(nom, ok) {
  console.log(`${ok ? "ok  " : "ECHEC"} ${nom}`);
  if (!ok) echecs++;
}
const rendre = (d) => assembler({ annonces: d.annonces.map((l) => l.donnee), masquees: d.masquees.map((l) => l.donnee), reste: d.reste });

const texte = fs.readFileSync(path.join(RACINE, "config", "myproperties-objets.json"), "utf8");
const d = decouper(texte, SITES);
cas("le fichier se rend à l'octet près", rendre(d) === texte);
cas("versJson rend le même texte que le fichier", versJson(JSON.parse(texte)) === texte);
cas("une ligne par annonce, dans l'ordre", d.annonces.every((l, i) => l.rang === i) && d.annonces.length === JSON.parse(texte).annonces.length);
cas("les biens masqués ont leurs lignes", d.masquees.length === JSON.parse(texte).masquees.length && d.masquees.length > 0);
cas("aucune ligne ne dépasse 100 ko", [...d.annonces, ...d.masquees].every((l) => l.donnee.length < 100_000));
cas("le reste garde l'ordre des clés du haut niveau", JSON.stringify(Object.keys(JSON.parse(d.reste))) === JSON.stringify(Object.keys(JSON.parse(texte))));
cas("le reste ne porte ni annonces ni masquées", JSON.parse(d.reste).annonces === null && JSON.parse(d.reste).masquees === null);
cas("chaque annonce garde sa donnée", d.annonces.every((l, i) => JSON.stringify(JSON.parse(l.donnee)) === JSON.stringify(JSON.parse(texte).annonces[i])));

const r = resumeDe({ slug: "a", description: ["x"], photos: [["a-01.jpg", "l1"], ["a-02.jpg", "l2"]], videos: [["a.mp4", ""], ["https://x/y", ""]], en: { titre: "T", description: ["y"], photos: ["c1", "c2"] } });
cas("le résumé n'a pas les textes longs", !("description" in r) && !("description" in r.en) && !("photos" in r.en) && r.photos.length === 1);
cas("le résumé garde tous les noms de fichiers", r.fichiers.photos.join() === "a-01.jpg,a-02.jpg" && r.fichiers.videos.join() === "a.mp4" && r.fichiers.documents.length === 0);
cas("le résumé ne touche pas l'annonce d'origine", (() => { const a = { slug: "b", description: ["x"], photos: [["p.jpg", ""], ["q.jpg", ""]] }; resumeDe(a); return a.description.length === 1 && a.photos.length === 2; })());
cas("une ligne a un résumé en JSON et un site", d.annonces.every((l) => typeof JSON.parse(l.resume).fichiers === "object" && typeof l.site === "string" && l.site !== ""));

cas("Marbella, Dubaï, puis le reste", siteDe({ localite_slug: "marbella" }, SITES) === "marbella" && siteDe({ localite_slug: "dubai" }, SITES) === "dubai" && siteDe({ localite_slug: "cologny" }, SITES) === "geneve");

// Un petit fichier sans « masquees » : rien n'est inventé.
const petit = versJson({ courtiers: [], annonces: [{ slug: "x", titre: "T", photos: [["x.jpg", "l"]] }], facettes: { a: [1, 2] } });
const dp = decouper(petit, SITES);
cas("sans masquees, le fichier se rend à l'identique", rendre(dp) === petit && !("masquees" in JSON.parse(dp.reste)) && dp.masquees.length === 0);
const vide = versJson({ annonces: [], masquees: [], z: 1 });
cas("des listes vides se rendent à l'identique", rendre(decouper(vide, SITES)) === vide);
const ordre = versJson({ masquees: [{ slug: "m" }], annonces: [{ slug: "a" }], courtiers: [] });
cas("un autre ordre de clés se rend à l'identique", rendre(decouper(ordre, SITES)) === ordre);

// La préparation : les tables, et le compteur à « 0 », deux fois de suite.
const db = await fauxD1();
await preparer(db);
await preparer(db);
const tables = db.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((t) => t.name);
cas("preparer crée les six tables, garde comprise", ["annonces", "documents", "etat", "garde", "journal", "masquees"].every((t) => tables.includes(t)));
cas("etat.version vaut « 0 », une seule ligne, après deux appels", JSON.stringify(db.sqlite.prepare("SELECT cle, valeur FROM etat").all().map((l) => ({ ...l }))) === JSON.stringify([{ cle: "version", valeur: "0" }]));
await db.prepare("UPDATE etat SET valeur = '7' WHERE cle = 'version'").run();
await preparer(db);
cas("preparer ne remet pas le compteur à zéro", (await db.prepare("SELECT valeur FROM etat WHERE cle = 'version'").first()).valeur === "7");

// ---- Lire et écrire D1, ligne par ligne, sous condition de version ----

const nb = async (base, sql, ...v) => (await base.prepare(sql).bind(...v).first()).n;
{
  const db = await fauxD1(); await preparer(db);
  await chargerD1(db, { [CHEMIN_DONNEES]: texte, [CHEMIN_R2]: "a.jpg\n" }, SITES);
  const e1 = await lireD1(db, [CHEMIN_DONNEES, CHEMIN_R2]);
  cas("lu comme écrit, à l'octet près", e1.textes[CHEMIN_DONNEES] === texte && e1.textes[CHEMIN_R2] === "a.jpg\n");
  cas("le chargement avance la version d'un cran", e1.tete === "d1" && e1.shas[CHEMIN_DONNEES] === "d1" && e1.shas[CHEMIN_R2] === "d1");
  let absent = "";
  try { await lireD1(db, ["config/inconnu.json"]); } catch (e) { absent = e.message; }
  cas("un chemin absent lève une erreur", absent === "config/inconnu.json absent de la base");
  const change = (t, slug, prix) => { const d = JSON.parse(t); d.annonces.find((a) => a.slug === slug).prix = prix; return versJson(d); };
  const [s1, s2] = JSON.parse(texte).annonces.map((a) => a.slug);
  const t1 = change(texte, s1, "CHF 1.-");
  const r = await ecrireD1(db, { etat: e1, fichiers: { [CHEMIN_DONNEES]: t1 }, message: "prix", auteur: { name: "G" }, sites: SITES, quand: 1 });
  cas("une seule ligne réécrite", r.ok && (await db.prepare("SELECT COUNT(*) n FROM annonces WHERE version > 1").first()).n === 1);
  cas("le journal garde l'avant et l'après", (await db.prepare("SELECT slug, message FROM journal").first()).slug === s1);
  const j = await db.prepare("SELECT * FROM journal").all();
  cas("une ligne de journal : avant, après, auteur en JSON", j.results.length === 1 && j.results[0].avant.includes("CHF 20") && j.results[0].apres.includes("CHF 1.-") && j.results[0].auteur === '{"name":"G"}' && j.results[0].quand === 1);
  const l1 = await lireD1(db, [CHEMIN_DONNEES]);
  cas("la version avance d'un cran", l1.tete === "d" + (Number(e1.tete.slice(1)) + 1));
  cas("relu comme écrit", l1.textes[CHEMIN_DONNEES] === t1 && r.shas[CHEMIN_DONNEES] === l1.tete);
  // Deux écritures parties du même état.
  const e2 = await lireD1(db, [CHEMIN_DONNEES]);
  const a = await ecrireD1(db, { etat: e2, fichiers: { [CHEMIN_DONNEES]: change(e2.textes[CHEMIN_DONNEES], s1, "CHF 2.-") }, message: "a", auteur: {}, sites: SITES, quand: 2 });
  const b = await ecrireD1(db, { etat: e2, fichiers: { [CHEMIN_DONNEES]: change(e2.textes[CHEMIN_DONNEES], s1, "CHF 3.-") }, message: "b", auteur: {}, sites: SITES, quand: 3 });
  cas("même annonce : la seconde est en conflit, rien d'écrasé", a.ok && !b.ok && b.conflit && (await lireD1(db, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES].includes("CHF 2.-"));
  cas("le conflit n'écrit ni journal ni version", (await nb(db, "SELECT COUNT(*) n FROM journal WHERE message = 'b'")) === 0 && (await lireD1(db, [CHEMIN_DONNEES])).tete === "d3");
  const e3 = await lireD1(db, [CHEMIN_DONNEES]);
  const tc = change(e3.textes[CHEMIN_DONNEES], s1, "CHF 4.-");
  const c = await ecrireD1(db, { etat: e3, fichiers: { [CHEMIN_DONNEES]: tc }, message: "c", auteur: {}, sites: SITES, quand: 4 });
  cas("relu comme écrit (c)", (await lireD1(db, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES] === tc);
  const d2 = await ecrireD1(db, { etat: e3, fichiers: { [CHEMIN_DONNEES]: change(e3.textes[CHEMIN_DONNEES], s2, "CHF 5.-") }, message: "d", auteur: {}, sites: SITES, quand: 5 });
  const fin = (await lireD1(db, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES];
  cas("deux annonces différentes : les deux passent", c.ok && d2.ok && fin.includes("CHF 4.-") && fin.includes("CHF 5.-"));
  cas("et le texte relu est celui des deux changements", fin === change(tc, s2, "CHF 5.-"));

  // Une écriture qui ne change rien.
  const e4 = await lireD1(db, [CHEMIN_DONNEES, CHEMIN_R2]);
  const journal4 = await nb(db, "SELECT COUNT(*) n FROM journal");
  const rien = await ecrireD1(db, { etat: e4, fichiers: { [CHEMIN_DONNEES]: e4.textes[CHEMIN_DONNEES], [CHEMIN_R2]: e4.textes[CHEMIN_R2] }, message: "rien", auteur: {}, sites: SITES, quand: 6 });
  cas("rien de changé : ok, rien d'écrit, version inchangée", rien.ok && (await lireD1(db, [CHEMIN_DONNEES])).tete === e4.tete && (await nb(db, "SELECT COUNT(*) n FROM journal")) === journal4);

  // Une annonce supprimée et photos-r2.txt changé dans le même appel : les deux, ou rien.
  const sansS2 = (t) => { const d = JSON.parse(t); d.annonces = d.annonces.filter((x) => x.slug !== s2); return versJson(d); };
  const e5 = await lireD1(db, [CHEMIN_DONNEES, CHEMIN_R2]);
  // Quelqu'un change photos-r2.txt entre-temps : l'écriture partie de e5 doit tout annuler.
  const autre = await ecrireD1(db, { etat: e5, fichiers: { [CHEMIN_R2]: "a.jpg\nb.jpg\n" }, message: "r2", auteur: {}, sites: SITES, quand: 7 });
  const perdue = await ecrireD1(db, { etat: e5, fichiers: { [CHEMIN_DONNEES]: sansS2(e5.textes[CHEMIN_DONNEES]), [CHEMIN_R2]: "" }, message: "suppr", auteur: {}, sites: SITES, quand: 8 });
  const apres5 = await lireD1(db, [CHEMIN_DONNEES, CHEMIN_R2]);
  cas("suppression et photos : conflit sur l'un, aucun des deux écrit", autre.ok && !perdue.ok && perdue.conflit && apres5.textes[CHEMIN_DONNEES] === e5.textes[CHEMIN_DONNEES] && apres5.textes[CHEMIN_R2] === "a.jpg\nb.jpg\n" && (await nb(db, "SELECT COUNT(*) n FROM annonces WHERE slug = ?", s2)) === 1);
  const t6 = sansS2(apres5.textes[CHEMIN_DONNEES]);
  const suppr = await ecrireD1(db, { etat: apres5, fichiers: { [CHEMIN_DONNEES]: t6, [CHEMIN_R2]: "a.jpg\n" }, message: "suppr", auteur: {}, sites: SITES, quand: 9 });
  const l6 = await lireD1(db, [CHEMIN_DONNEES, CHEMIN_R2]);
  cas("suppression et photos : les deux écrits", suppr.ok && l6.textes[CHEMIN_DONNEES] === t6 && l6.textes[CHEMIN_R2] === "a.jpg\n" && (await nb(db, "SELECT COUNT(*) n FROM annonces WHERE slug = ?", s2)) === 0);
  cas("la suppression au journal : un avant, pas d'après", (await db.prepare("SELECT slug FROM journal WHERE message = 'suppr'").all()).results.map((x) => x.slug).join() === s2 && (await db.prepare("SELECT avant, apres FROM journal WHERE message = 'suppr' AND slug = ?").bind(s2).first()).apres === null);
  cas("les rangs se resserrent après la suppression", JSON.stringify((await db.prepare("SELECT rang FROM annonces ORDER BY rang").all()).results.map((x) => x.rang)) === JSON.stringify(JSON.parse(t6).annonces.map((_, i) => i)));

  // Un document seul, parti d'un état dépassé : conflit.
  const e7 = await lireD1(db, [CHEMIN_R2]);
  const premier = await ecrireD1(db, { etat: e7, fichiers: { [CHEMIN_R2]: "x.jpg\n" }, message: "x", auteur: {}, sites: SITES, quand: 10 });
  const second = await ecrireD1(db, { etat: e7, fichiers: { [CHEMIN_R2]: "y.jpg\n" }, message: "y", auteur: {}, sites: SITES, quand: 11 });
  cas("un document seul : la seconde écriture est en conflit", premier.ok && !second.ok && second.conflit && (await lireD1(db, [CHEMIN_R2])).textes[CHEMIN_R2] === "x.jpg\n");
  const jx = await db.prepare("SELECT * FROM journal WHERE message = 'x'").all();
  cas("un document seul laisse une ligne de journal sans annonce", jx.results.length === 1 && jx.results[0].slug === null && jx.results[0].avant === null && jx.results[0].apres === null && jx.results[0].auteur === "{}" && jx.results[0].quand === 10);
  cas("le sha du document suit sa version", premier.shas[CHEMIN_R2] === (await lireD1(db, [CHEMIN_R2])).shas[CHEMIN_R2]);

  // Une annonce déplacée vers masquees.
  const e8 = await lireD1(db, [CHEMIN_DONNEES]);
  const s3 = JSON.parse(e8.textes[CHEMIN_DONNEES]).annonces[2].slug;
  const d8 = JSON.parse(e8.textes[CHEMIN_DONNEES]);
  const bien = d8.annonces.splice(2, 1)[0];
  d8.masquees.unshift(bien);
  const t8 = versJson(d8);
  const dep = await ecrireD1(db, { etat: e8, fichiers: { [CHEMIN_DONNEES]: t8 }, message: "masquer", auteur: {}, sites: SITES, quand: 12 });
  const j8 = await db.prepare("SELECT slug, avant, apres FROM journal WHERE message = 'masquer'").all();
  cas("déplacée vers masquees : relu comme écrit", dep.ok && (await lireD1(db, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES] === t8);
  cas("déplacée : dans masquees, plus dans annonces, une ligne de journal", (await nb(db, "SELECT COUNT(*) n FROM masquees WHERE slug = ?", s3)) === 1 && (await nb(db, "SELECT COUNT(*) n FROM annonces WHERE slug = ?", s3)) === 0 && j8.results.length === 1 && j8.results[0].slug === s3 && j8.results[0].avant === j8.results[0].apres);

  // Une annonce ajoutée en tête : les rangs suivent, sans nouvelle version ni journal pour les autres.
  const e9 = await lireD1(db, [CHEMIN_DONNEES]);
  const d9 = JSON.parse(e9.textes[CHEMIN_DONNEES]);
  d9.annonces.unshift({ ...structuredClone(d9.annonces[0]), slug: "nouvelle-en-tete", titre: "Nouvelle" });
  const t9 = versJson(d9);
  const versionsAvant = JSON.stringify(e9.versions.annonces);
  const ajout = await ecrireD1(db, { etat: e9, fichiers: { [CHEMIN_DONNEES]: t9 }, message: "ajout", auteur: {}, sites: SITES, quand: 13 });
  const l9 = await lireD1(db, [CHEMIN_DONNEES]);
  const { ["nouvelle-en-tete"]: _n, ...restants } = l9.versions.annonces;
  cas("ajoutée en tête : relu comme écrit", ajout.ok && l9.textes[CHEMIN_DONNEES] === t9);
  cas("ajoutée en tête : les autres gardent leur version", JSON.stringify(Object.fromEntries(Object.keys(JSON.parse(versionsAvant)).map((k) => [k, restants[k]]))) === versionsAvant);
  cas("ajoutée en tête : une seule ligne de journal", (await db.prepare("SELECT slug FROM journal WHERE message = 'ajout'").all()).results.map((x) => x.slug).join() === "nouvelle-en-tete");
  const doublon = await ecrireD1(db, { etat: e9, fichiers: { [CHEMIN_DONNEES]: t9 }, message: "doublon", auteur: {}, sites: SITES, quand: 14 });
  cas("ajoutée deux fois depuis le même état : conflit", !doublon.ok && doublon.conflit);

  // Un lot de 150 annonces changées : aucune requête au-delà de 100 paramètres.
  const e10 = await lireD1(db, [CHEMIN_DONNEES]);
  const d10 = JSON.parse(e10.textes[CHEMIN_DONNEES]);
  for (const x of d10.annonces.slice(0, 150)) x.prix = "CHF 150.-";
  const t10 = versJson(d10);
  const lot = await ecrireD1(db, { etat: e10, fichiers: { [CHEMIN_DONNEES]: t10 }, message: "lot", auteur: {}, sites: SITES, quand: 15 });
  cas("150 annonces changées : écrites, relues comme écrites", lot.ok && (await lireD1(db, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES] === t10 && (await nb(db, "SELECT COUNT(*) n FROM journal WHERE message = 'lot'")) === 150);
  // Le même lot, parti d'un état dépassé : tout est annulé.
  const d11 = JSON.parse(e10.textes[CHEMIN_DONNEES]);
  for (const x of d11.annonces.slice(0, 150)) x.prix = "CHF 151.-";
  const lot2 = await ecrireD1(db, { etat: e10, fichiers: { [CHEMIN_DONNEES]: versJson(d11) }, message: "lot2", auteur: {}, sites: SITES, quand: 16 });
  cas("150 annonces depuis un état dépassé : conflit, rien d'écrit", !lot2.ok && lot2.conflit && (await lireD1(db, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES] === t10);

  // Une autre erreur que le conflit remonte telle quelle.
  let leve = false;
  try { await ecrireD1({ ...db, batch: async () => { throw new Error("D1 en panne"); } }, { etat: await lireD1(db, [CHEMIN_R2]), fichiers: { [CHEMIN_R2]: "z\n" }, message: "z", auteur: {}, sites: SITES, quand: 17 }); } catch (e) { leve = e.message === "D1 en panne"; }
  cas("une autre erreur remonte telle quelle", leve);
  const parCause = await ecrireD1({ ...db, batch: async () => { throw new Error("D1_ERROR", { cause: new Error("CHECK constraint failed: conflit_de_version") }); } }, { etat: await lireD1(db, [CHEMIN_R2]), fichiers: { [CHEMIN_R2]: "z\n" }, message: "z", auteur: {}, sites: SITES, quand: 18 });
  cas("le conflit se reconnaît aussi dans la cause de l'erreur", !parCause.ok && parCause.conflit);
}

// ---- Les rangs sous deux écritures concurrentes ----
{
  const petitTexte = (slugs) => versJson({ courtiers: [], annonces: slugs.map((slug) => ({ slug, titre: slug, prix: "CHF 1.-", localite_slug: "cologny" })), masquees: [] });
  const rangsEnBase = async (base) => (await base.prepare("SELECT slug, rang FROM annonces ORDER BY rang, slug").all()).results.map((x) => x.rang);
  const suite = (n) => JSON.stringify(Array.from({ length: n }, (_, i) => i));
  const avec = (t, f) => { const d = JSON.parse(t); f(d); return versJson(d); };

  // A retire s1 et passe ; B, parti du même état, change le prix de s3 : le rang de s3 ne doit pas être écrasé.
  const db = await fauxD1(); await preparer(db);
  await chargerD1(db, { [CHEMIN_DONNEES]: petitTexte(["s0", "s1", "s2", "s3", "s4"]) }, SITES);
  const e = await lireD1(db, [CHEMIN_DONNEES]);
  const a = await ecrireD1(db, { etat: e, fichiers: { [CHEMIN_DONNEES]: avec(e.textes[CHEMIN_DONNEES], (d) => { d.annonces = d.annonces.filter((x) => x.slug !== "s1"); }) }, message: "a", auteur: {}, sites: SITES, quand: 1 });
  const b = await ecrireD1(db, { etat: e, fichiers: { [CHEMIN_DONNEES]: avec(e.textes[CHEMIN_DONNEES], (d) => { d.annonces.find((x) => x.slug === "s3").prix = "CHF 9.-"; }) }, message: "b", auteur: {}, sites: SITES, quand: 2 });
  const fin = (await lireD1(db, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES];
  cas("un prix changé pendant une suppression : les rangs restent 0..n-1", a.ok && b.ok && JSON.stringify(await rangsEnBase(db)) === suite(4));
  cas("et le texte relu porte les deux changements", fin === avec(petitTexte(["s0", "s2", "s3", "s4"]), (d) => { d.annonces.find((x) => x.slug === "s3").prix = "CHF 9.-"; }));

  // Deux ajouts en fin de liste depuis le même état : le second en conflit, puis rejoué, il passe.
  const db2 = await fauxD1(); await preparer(db2);
  await chargerD1(db2, { [CHEMIN_DONNEES]: petitTexte(["s0", "s1", "s2", "s3"]) }, SITES);
  const e2 = await lireD1(db2, [CHEMIN_DONNEES]);
  const ajouter = (t, slug) => avec(t, (d) => { d.annonces.push({ slug, titre: slug, prix: "CHF 1.-", localite_slug: "cologny" }); });
  const x = await ecrireD1(db2, { etat: e2, fichiers: { [CHEMIN_DONNEES]: ajouter(e2.textes[CHEMIN_DONNEES], "x") }, message: "x", auteur: {}, sites: SITES, quand: 1 });
  const y = await ecrireD1(db2, { etat: e2, fichiers: { [CHEMIN_DONNEES]: ajouter(e2.textes[CHEMIN_DONNEES], "y") }, message: "y", auteur: {}, sites: SITES, quand: 2 });
  cas("deux ajouts en fin depuis le même état : le second en conflit", x.ok && !y.ok && y.conflit && JSON.stringify(await rangsEnBase(db2)) === suite(5));
  const e3 = await lireD1(db2, [CHEMIN_DONNEES]);
  const ty = ajouter(e3.textes[CHEMIN_DONNEES], "y");
  const y2 = await ecrireD1(db2, { etat: e3, fichiers: { [CHEMIN_DONNEES]: ty }, message: "y", auteur: {}, sites: SITES, quand: 3 });
  cas("rejoué depuis l'état neuf, il passe : rangs 0..n-1, relu comme écrit", y2.ok && JSON.stringify(await rangsEnBase(db2)) === suite(6) && (await lireD1(db2, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES] === ty);

  // Masquer pousse en fin de masquees : deux masquages concurrents, le second en conflit.
  const e4 = await lireD1(db2, [CHEMIN_DONNEES]);
  const masquer = (t, slug) => avec(t, (d) => { const i = d.annonces.findIndex((z) => z.slug === slug); d.masquees.push(...d.annonces.splice(i, 1)); });
  const m1 = await ecrireD1(db2, { etat: e4, fichiers: { [CHEMIN_DONNEES]: masquer(e4.textes[CHEMIN_DONNEES], "x") }, message: "m1", auteur: {}, sites: SITES, quand: 4 });
  const m2 = await ecrireD1(db2, { etat: e4, fichiers: { [CHEMIN_DONNEES]: masquer(e4.textes[CHEMIN_DONNEES], "y") }, message: "m2", auteur: {}, sites: SITES, quand: 5 });
  cas("deux masquages concurrents : le second en conflit", m1.ok && !m2.ok && m2.conflit);
}

// ---- Un ajout ou une suppression ne bloque pas une écriture sur une autre annonce ----
{
  const petitTexte = (slugs) => versJson({ courtiers: [], annonces: slugs.map((slug) => ({ slug, titre: slug, prix: "CHF 1.-", localite_slug: "cologny" })), masquees: [] });
  const avec = (t, f) => { const d = JSON.parse(t); f(d); return versJson(d); };
  const ecrire = (base, e, f, message) => ecrireD1(base, { etat: e, fichiers: { [CHEMIN_DONNEES]: avec(e.textes[CHEMIN_DONNEES], f) }, message, auteur: {}, sites: SITES, quand: 1 });
  const rangs = async (base) => JSON.stringify((await base.prepare("SELECT rang FROM annonces ORDER BY rang").all()).results.map((x) => x.rang));
  const prix = (slug, p) => (d) => { d.annonces.find((x) => x.slug === slug).prix = p; };

  // Un ajout en fin, puis un prix changé depuis le même état : les deux passent.
  const db = await fauxD1(); await preparer(db);
  await chargerD1(db, { [CHEMIN_DONNEES]: petitTexte(["s0", "s1", "s2"]) }, SITES);
  const e = await lireD1(db, [CHEMIN_DONNEES]);
  const a = await ecrire(db, e, (d) => { d.annonces.push({ slug: "x", titre: "x", prix: "CHF 1.-", localite_slug: "cologny" }); }, "ajout");
  const b = await ecrire(db, e, prix("s1", "CHF 9.-"), "prix");
  const fin = (await lireD1(db, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES];
  cas("un ajout et un prix depuis le même état : les deux passent", a.ok && b.ok && fin === avec(petitTexte(["s0", "s1", "s2", "x"]), prix("s1", "CHF 9.-")));

  // Une suppression, puis un ajout en fin depuis le même état : l'ajout prendrait un rang troué (conflit, rien
  // d'écrit) ; rejoué depuis l'état neuf, comme modifierDepot le fait, il passe.
  const db2 = await fauxD1(); await preparer(db2);
  await chargerD1(db2, { [CHEMIN_DONNEES]: petitTexte(["s0", "s1", "s2"]) }, SITES);
  const e2 = await lireD1(db2, [CHEMIN_DONNEES]);
  const ajouterY = (d) => { d.annonces.push({ slug: "y", titre: "y", prix: "CHF 1.-", localite_slug: "cologny" }); };
  const c = await ecrire(db2, e2, (d) => { d.annonces = d.annonces.filter((x) => x.slug !== "s0"); }, "suppr");
  const d2 = await ecrire(db2, e2, ajouterY, "ajout");
  cas("une suppression puis un ajout en fin depuis le même état : conflit, aucun rang troué", c.ok && !d2.ok && d2.conflit && (await rangs(db2)) === "[0,1]");
  const d3 = await ecrire(db2, await lireD1(db2, [CHEMIN_DONNEES]), ajouterY, "ajout");
  cas("rejoué depuis l'état neuf : il passe, rangs 0..n-1", d3.ok && (await rangs(db2)) === "[0,1,2]" && (await lireD1(db2, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES] === petitTexte(["s1", "s2", "y"]));

  // Un ajout en tête décale les rangs ; un ajout en fin parti du même état prendrait un rang déjà pris : conflit.
  const db3 = await fauxD1(); await preparer(db3);
  await chargerD1(db3, { [CHEMIN_DONNEES]: petitTexte(["s0", "s1"]) }, SITES);
  const e3 = await lireD1(db3, [CHEMIN_DONNEES]);
  const t1 = await ecrire(db3, e3, (d) => { d.annonces.unshift({ slug: "t", titre: "t", prix: "CHF 1.-", localite_slug: "cologny" }); }, "tete");
  const f1 = await ecrire(db3, e3, (d) => { d.annonces.push({ slug: "f", titre: "f", prix: "CHF 1.-", localite_slug: "cologny" }); }, "fin");
  cas("un ajout en tête et un en fin depuis le même état : le second en conflit, rangs intacts", t1.ok && !f1.ok && f1.conflit && (await rangs(db3)) === "[0,1,2]");

  // Un import remet les lignes à la version du chargement : un état lu avant ne passe plus.
  const v = (await lireD1(db3, [CHEMIN_DONNEES])).versions.annonces;
  await chargerD1(db3, { [CHEMIN_DONNEES]: petitTexte(["s0", "s1"]) }, SITES);
  const apres = await lireD1(db3, [CHEMIN_DONNEES]);
  cas("après un import, chaque ligne porte la version du chargement", Object.values(apres.versions.annonces).every((n) => n === Number(apres.tete.slice(1))) && Object.values(v).every((n) => n < Number(apres.tete.slice(1))));
}

if (echecs) { console.log(`\n${echecs} échec(s)`); process.exit(1); }
console.log("\ntout passe");
