// Les recherches des clients de Greg, le propriétaire et le partage d'un bien,
// depuis WhatsApp (src/clients.js) : contre la vraie gestion
// (templates/myproperties/_worker.js, fausse API GitHub et faux R2), comme le
// banc de la simulation. Ce qu'on garde : Alix fait ce que fait la gestion,
// rien ne va dans le dépôt, et ces outils n'existent que pour Greg et Julien.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { CONSIGNES_CLIENTS, NOMS_CLIENTS, OUTILS_CLIENTS, corpsRecherche, decrirePrive, outilClients, resumeCriteres } from "../src/clients.js";
import { consignesCapacites } from "../src/capacites.js";
import { journalOutil } from "../src/conversation.js";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..", "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { fauxGithub, fauxR2, donneesDeTest } = await import(pathToFileURL(path.join(RACINE, "tests", "gestion-faux.mjs")));

const CLE = "k".repeat(40);
const GESTION_URL = "https://fourseasonsproperties.ch";
const COMPTE = "gl@fourseasonsgroup.ch";
const R2 = fauxR2();
const site = {
  GESTION_COMPTES: JSON.stringify([{ courtier: "gregory-lyonnet", email: COMPTE, role: "admin", hash: await fabriquerHash("essai-local") }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GESTION_ALIX_CLE: CLE, GESTION_ALIX_COMPTES: COMPTE, PHOTOS: R2,
  ASSETS: { fetch: () => new Response("absent", { status: 404 }) },
};
const github = fauxGithub(RACINE);
const versGithub = globalThis.fetch;
globalThis.fetch = (url, o) => (String(url).startsWith(GESTION_URL) ? worker.fetch(new Request(url, o), site) : versGithub(url, o));
const env = { GESTION_URL, GESTION_ALIX_CLE: CLE };
const outil = (nom, e) => outilClients(env, nom, e, { compte: COMPTE });

const donnees = JSON.parse(donneesDeTest(RACINE));
const chiffre = (a, cle) => Number(String((a.details || []).find((d) => d[0] === cle)?.[1] ?? "").replace(/[^\d]/g, "")) || null;
const villa = donnees.annonces.find((a) => a.courtier === "gregory-lyonnet" && a.transaction === "vente" && /^CHF [\d’]/.test(a.prix) && a.categorie === "Villa" && chiffre(a, "Chambres"));
const prix = Number(villa.prix.replace(/[^\d]/g, ""));

test("les outils : une recherche se note, se liste, se modifie, et donne ses biens", async () => {
  const commits = github.commits.length;
  const ajout = await outil("recherche_client", { client: { nom: "M. Smith", telephone: "+44 7700 900000" }, transaction: "vente", communes: [villa.localite], types: ["maison"], budget_max: prix, devise: "CHF" });
  const id = /id (r[0-9a-f]{10})/.exec(ajout)?.[1];
  assert.ok(id, ajout);
  assert.match(ajout, /M\. Smith/);
  assert.match(ajout, /bien\(s\) correspondent/);
  assert.equal(github.commits.length, commits, "rien dans le dépôt");

  const liste = await outil("lister_recherches_clients", { client: "smith" });
  assert.match(liste, new RegExp(`${id} : M\\. Smith`));

  const biens = await outil("biens_pour_recherche", { id });
  assert.match(biens, new RegExp(`slug ${villa.slug}`));
  assert.match(biens, new RegExp(villa.prix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

  const modif = await outil("recherche_client", { id, budget_max: Math.round(prix / 3), chambres_min: 0 });
  assert.match(modif, /modifiée/);
  assert.match(modif, /M\. Smith/, "le client reste");
  assert.doesNotMatch(await outil("biens_pour_recherche", { id }), new RegExp(`slug ${villa.slug}`));

  assert.match(await outil("supprimer_recherche_client", { id }), /M\. Smith supprimée/);
  assert.match(await outil("lister_recherches_clients", {}), /Aucune recherche/);
});

test("les outils : le propriétaire et le partage d'un bien, relus avec ses recherches", async () => {
  const ajout = await outil("recherche_client", { client: { nom: "Mme Rossi" }, communes: [villa.localite], types: ["maison"] });
  const id = /id (r[0-9a-f]{10})/.exec(ajout)[1];
  const p = await outil("proprietaire_bien", { slug: villa.slug, nom: "Famille Test", telephone: "+41 22 000 00 00", adresse_postale: "Chemin du Test 1\n1223 Cologny" });
  assert.match(p, /Famille Test, \+41 22 000 00 00, Chemin du Test 1, 1223 Cologny/);
  assert.match(p, /en direct/);
  const s = await outil("partage_bien", { slug: villa.slug, mode: "partage", agence: "Agence Test", contact: "+41 79 000 00 00" });
  assert.match(s, /partagé avec Agence Test \(\+41 79 000 00 00\)/);
  assert.match(s, /Famille Test/, "le propriétaire reste");
  const lu = await outil("lire_bien_prive", { slug: villa.slug });
  assert.match(lu, new RegExp(`Mme Rossi \\(${id}\\)`));
  assert.match(lu, /jamais pour un client, un partenaire ou un visiteur/);
  assert.match(await outil("partage_bien", { slug: villa.slug, mode: "direct" }), /Mandat : en direct/);
  assert.match(await outil("proprietaire_bien", { slug: villa.slug }), /Que faut-il noter/);
  assert.doesNotMatch(JSON.stringify(github.donnees()), /Famille Test|Agence Test|Rossi/, "la donnée publique n'en sait rien");
  const brut = new TextDecoder().decode(R2.objets.get("acces/clients.json").octets);
  assert.doesNotMatch(brut, /Famille Test|Rossi/, "chiffré dans R2");
});

test("une erreur de la gestion revient en clair", async () => {
  await assert.rejects(outil("recherche_client", { client: { nom: "X", email: "pas-un-mail" } }), /e-mail/);
  await assert.rejects(outil("lire_bien_prive", { slug: "inconnu-xyz" }), /introuvable/i);
  assert.equal(await outil("recherche_client", { transaction: "vente" }), "Il me faut au moins le nom du client.");
  await assert.rejects(outilClients(env, "lister_recherches_clients", {}, { compte: null }), /compte de gestion/);
});

test("corpsRecherche ne transmet que ce qui est donné", () => {
  assert.deepEqual(corpsRecherche({ id: "r0", budget_max: 5 }), { criteres: { budgetMax: 5 } });
  assert.deepEqual(corpsRecherche({ client: { nom: "A", email: null }, notes: "n" }), { client: { nom: "A" }, notes: "n" });
  assert.equal(resumeCriteres({ transaction: "location", budgetMax: 30000, devise: "CHF", periode: "mois", chambres: 3 }), "location, jusqu'à CHF 30’000 / mois, 3 chambres au moins");
  assert.equal(decrirePrive({}).startsWith("Propriétaire : non renseigné. Mandat : en direct."), true);
});

test("seulement pour Greg et Julien : ni les partenaires ni les visiteurs n'ont ces outils", () => {
  const greg = fs.readFileSync(path.join(ICI, "..", "src", "conversation.js"), "utf8");
  assert.match(greg, /\.\.\.OUTILS_CLIENTS/);
  for (const f of ["partenaires/conversation.js", "visiteurs/conversation.js"]) {
    const code = fs.readFileSync(path.join(ICI, "..", "src", f), "utf8");
    assert.doesNotMatch(code, /clients\.js|OUTILS_CLIENTS|outilClients/, f);
    for (const nom of NOMS_CLIENTS) assert.ok(!code.includes(`"${nom}"`), `${nom} dans ${f}`);
  }
  assert.equal(OUTILS_CLIENTS.length, NOMS_CLIENTS.size);
  assert.match(CONSIGNES_CLIENTS, /ne sortent jamais vers un client, un partenaire ou un visiteur/);
  assert.match(consignesCapacites({}), /recherches de tes clients/);
});

test("les journaux ne gardent ni téléphone, ni e-mail, ni adresse", () => {
  const j = JSON.parse(journalOutil({ client: { nom: "A", telephone: "+41 79", email: "a@b.ch" }, adresse_postale: "Rue 1", contact: "+41", slug: "x" }));
  assert.equal(j.client.telephone, "(masqué)");
  assert.equal(j.client.email, "(masqué)");
  assert.equal(j.adresse_postale, "(masqué)");
  assert.equal(j.contact, "(masqué)");
  assert.equal(j.slug, "x");
});

test("aucun artefact typographique dans les consignes", () => {
  assert.doesNotMatch(CONSIGNES_CLIENTS + JSON.stringify(OUTILS_CLIENTS), /[·—–]|Grégory|Lyonnet/);
});
