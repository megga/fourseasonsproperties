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
const { decouper, assembler, resumeDe, siteDe, preparer } = await import(
  pathToFileURL(path.join(RACINE, "templates", "myproperties", "gestion", "annonces-d1.mjs"))
);
const { versJson } = await import(pathToFileURL(path.join(RACINE, "templates", "myproperties", "gestion", "depot.mjs")));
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
cas("preparer crée les cinq tables", ["annonces", "documents", "etat", "journal", "masquees"].every((t) => tables.includes(t)));
cas("etat.version vaut « 0 », une seule ligne, après deux appels", JSON.stringify(db.sqlite.prepare("SELECT cle, valeur FROM etat").all().map((l) => ({ ...l }))) === JSON.stringify([{ cle: "version", valeur: "0" }]));
await db.prepare("UPDATE etat SET valeur = '7' WHERE cle = 'version'").run();
await preparer(db);
cas("preparer ne remet pas le compteur à zéro", (await db.prepare("SELECT valeur FROM etat WHERE cle = 'version'").first()).valeur === "7");

if (echecs) { console.log(`\n${echecs} échec(s)`); process.exit(1); }
console.log("\ntout passe");
