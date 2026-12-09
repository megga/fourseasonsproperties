// Les partenaires de Greg (gestion/partenaires.mjs, vocal du 09.12.2026) : un carnet à part des clients, dans la base
// D1 des recherches. Ce qu'on garde : rien dans le dépôt ni dans R2, un courtier ne voit que ses partenaires (un admin
// tous), les champs sont bornés et vérifiés, un nombre maximum par courtier, et une table plus ancienne reçoit ses
// colonnes manquantes une fois.
//
// Usage : node tests/gestion-partenaires.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash, signer } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { basePartenaires, oublierBasePartenaires } = await import(pathToFileURL(path.join(SITE, "gestion", "partenaires.mjs")));
const { fauxD1, fauxGithub, fauxR2 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const ORIGINE = "https://gestion.fourseasonsproperties.ch";
const HASH = await fabriquerHash("mot-de-passe-de-test");
const CLE = "k".repeat(40);
const COMPTES = [
  { courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: HASH },
  { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: HASH },
];
const R2 = fauxR2();
const D1 = await fauxD1();
const env = (extra = {}) => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton",
  GESTION_ALIX_CLE: CLE, GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch, lea@fourseasonsproperties.ch",
  PHOTOS: R2, RECHERCHES: D1, ...extra,
  ASSETS: { fetch: (r) => new Response(`CONTENU:${new URL(r.url).pathname}`) },
});
const GREG = "gregory-lyonnet", LEA = "lea-frossard";
// La session de la gestion : son cookie signé, comme après la connexion. alix : la clé d'Alix au nom d'un compte.
const cookie = async (courtier) => `mp_gestion=${await signer({ c: courtier, exp: Math.floor(Date.now() / 1000) + 600 }, "s".repeat(40))}`;
const ALIX = { Authorization: `Bearer ${CLE}`, "X-Gestion-Compte": "gl@fourseasonsgroup.ch" };
async function appel(chemin, { methode = "GET", qui = GREG, alix = false, corps, brut, e = env() } = {}) {
  const r = await worker.fetch(new Request(ORIGINE + "/api/gestion" + chemin, {
    method: methode,
    headers: { ...(alix ? ALIX : { Cookie: await cookie(qui) }), ...(corps || brut ? { "Content-Type": "application/json" } : {}) },
    body: brut ?? (corps ? JSON.stringify(corps) : undefined),
  }), e);
  return { status: r.status, corps: await r.json().catch(() => null) };
}

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const github = fauxGithub(RACINE);

console.log("Le carnet");
const vide = await appel("/partenaires");
cas("au premier appel, la table se crée et le carnet est vide", vide.status === 200 && Array.isArray(vide.corps.partenaires) && !vide.corps.partenaires.length);
const cree = await appel("/partenaires", { methode: "POST", corps: { prenom: "  Marc ", nom: "Dupuis  ", email: " Marc.Dupuis@Notaire.CH ", telephone: "+41 22 700 00 00", societe: " Étude   Dupuis ", notes: "Notaire à Carouge\nRapide" } });
const marc = cree.corps?.partenaire;
cas("un partenaire se crée, nettoyé (espaces, e-mail en minuscules)", cree.status === 201 && /^p[0-9a-f]{10}$/.test(marc.id)
  && marc.prenom === "Marc" && marc.nom === "Dupuis" && marc.email === "marc.dupuis@notaire.ch" && marc.societe === "Étude Dupuis"
  && marc.telephone === "+41 22 700 00 00" && marc.notes === "Notaire à Carouge\nRapide" && marc.courtier === "gregory-lyonnet");
cas("rien dans le dépôt ni dans R2", github.commits.length === 0 && R2.objets.size === 0);
cas("rangé dans la table « partenaires » de la base des recherches", D1.sqlite.prepare("SELECT COUNT(*) AS n FROM partenaires").get().n === 1);

const societe = await appel("/partenaires", { methode: "POST", corps: { societe: "Banque Lémanique" } });
cas("une société seule suffit", societe.status === 201 && societe.corps.partenaire.nom === "" && societe.corps.partenaire.societe === "Banque Lémanique");
const sansNom = await appel("/partenaires", { methode: "POST", corps: { prenom: "Paul", email: "paul@exemple.ch" } });
cas("sans nom ni société : refusé", sansNom.status === 400 && /nom ou la société/.test(sansNom.corps.erreur));
const mauvais = await appel("/partenaires", { methode: "POST", corps: { nom: "Faux", email: "pas-un-email" } });
cas("un e-mail qui n'en est pas un : refusé", mauvais.status === 400 && /e-mail/.test(mauvais.corps.erreur));
const long = await appel("/partenaires", { methode: "POST", corps: { prenom: "P".repeat(300), nom: "N".repeat(500), telephone: "joignable le soir ".repeat(10), societe: "S".repeat(400), notes: "x".repeat(5000) } });
const l = long.corps?.partenaire;
cas("les longueurs sont bornées, le téléphone est libre", long.status === 201 && l.prenom.length === 80 && l.nom.length === 120 && l.societe.length === 160
  && l.telephone.length === 40 && l.telephone.startsWith("joignable le soir") && l.notes.length === 2000);
cas("une requête illisible : 400", (await appel("/partenaires", { methode: "POST", brut: "{pas du json" })).status === 400
  && (await appel("/partenaires", { methode: "POST", corps: ["nom"] })).status === 400);

const liste = (await appel("/partenaires")).corps.partenaires;
cas("le dernier ajouté d'abord", liste.length === 3 && liste[0].id === l.id && liste[2].id === marc.id);

const parAlix = await appel("/partenaires", { alix: true });
const ecritAlix = await appel("/partenaires", { alix: true, methode: "POST", corps: { nom: "Par Alix" } });
cas("Alix (sa clé) ne lit ni n'écrit le carnet : 403", parAlix.status === 403 && parAlix.corps.erreur === "Réservé à la gestion."
  && ecritAlix.status === 403 && (await appel(`/partenaires/${marc.id}`, { alix: true, methode: "DELETE" })).status === 403
  && !(await appel("/partenaires")).corps.partenaires.some((p) => p.nom === "Par Alix"));

console.log("Modifier, supprimer");
const modifie = await appel(`/partenaires/${marc.id}`, { methode: "PUT", corps: { telephone: "+41 79 000 00 00" } });
cas("seuls les champs donnés changent", modifie.status === 200 && modifie.corps.partenaire.telephone === "+41 79 000 00 00"
  && modifie.corps.partenaire.nom === "Dupuis" && modifie.corps.partenaire.societe === "Étude Dupuis" && modifie.corps.partenaire.cree === marc.cree);
const vidant = await appel(`/partenaires/${societe.corps.partenaire.id}`, { methode: "PUT", corps: { societe: "" } });
cas("une modification qui ôte nom et société : refusée, rien ne change", vidant.status === 400
  && (await appel("/partenaires")).corps.partenaires.some((p) => p.societe === "Banque Lémanique"));
cas("un identifiant inconnu : 404", (await appel("/partenaires/p0000000000", { methode: "PUT", corps: { nom: "X" } })).status === 404
  && (await appel("/partenaires/autre-chose")).status === 404);

console.log("Les droits");
const deLea = await appel("/partenaires", { methode: "POST", qui: LEA, corps: { nom: "Rochat", societe: "Rochat Architectes" } });
const listeLea = (await appel("/partenaires", { qui: LEA })).corps.partenaires;
cas("un courtier ne voit que ses partenaires", deLea.status === 201 && listeLea.length === 1 && listeLea[0].nom === "Rochat");
cas("un admin les voit tous", (await appel("/partenaires")).corps.partenaires.some((p) => p.id === deLea.corps.partenaire.id));
cas("un courtier ne modifie ni ne supprime ceux d'un autre", (await appel(`/partenaires/${marc.id}`, { methode: "PUT", qui: LEA, corps: { nom: "Pris" } })).status === 404
  && (await appel(`/partenaires/${marc.id}`, { methode: "DELETE", qui: LEA })).status === 404
  && (await appel("/partenaires")).corps.partenaires.find((p) => p.id === marc.id).nom === "Dupuis");

const supprime = await appel(`/partenaires/${l.id}`, { methode: "DELETE" });
cas("un partenaire se supprime", supprime.status === 200 && supprime.corps.supprime === l.id && !(await appel("/partenaires")).corps.partenaires.some((p) => p.id === l.id));

console.log("Les bornes et la base");
const insertion = D1.sqlite.prepare("INSERT INTO partenaires (id, courtier, cree, modifie, nom) VALUES (?, 'lea-frossard', ?, ?, 'X')");
for (let i = 0; i < 499; i++) insertion.run("p" + String(i).padStart(10, "0"), "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z");
const deTrop = await appel("/partenaires", { methode: "POST", qui: LEA, corps: { nom: "Un de trop" } });
cas("500 partenaires au plus par courtier", deTrop.status === 400 && /500 partenaires/.test(deTrop.corps.erreur));
cas("…sans gêner ceux d'un autre courtier", (await appel("/partenaires", { methode: "POST", corps: { nom: "Encore un" } })).status === 201);

oublierBasePartenaires();
cas("sans la base branchée : 503", (await appel("/partenaires", { e: env({ RECHERCHES: undefined }) })).status === 503);

// Une table d'une version plus ancienne, sans société ni notes : les colonnes s'ajoutent une fois.
const ancienne = await fauxD1();
ancienne.sqlite.exec("CREATE TABLE partenaires (id TEXT PRIMARY KEY, courtier TEXT NOT NULL, cree TEXT NOT NULL, modifie TEXT NOT NULL, prenom TEXT NOT NULL DEFAULT '', nom TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', telephone TEXT NOT NULL DEFAULT '')");
ancienne.sqlite.exec("INSERT INTO partenaires (id, courtier, cree, modifie, nom) VALUES ('p00000000aa', 'gregory-lyonnet', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z', 'Ancien')");
oublierBasePartenaires();
const repris = await appel("/partenaires", { e: env({ RECHERCHES: ancienne }) });
const colonnes = ancienne.sqlite.prepare("PRAGMA table_info(partenaires)").all().map((c) => c.name);
cas("une table plus ancienne reçoit société et notes, ses lignes restent", repris.status === 200 && colonnes.includes("societe") && colonnes.includes("notes")
  && repris.corps.partenaires[0].nom === "Ancien" && repris.corps.partenaires[0].societe === "");
// Deux requêtes en même temps : la seconde trouve la colonne déjà ajoutée (« duplicate column »), sans erreur.
const doublon = await fauxD1();
doublon.sqlite.exec("CREATE TABLE partenaires (id TEXT PRIMARY KEY, courtier TEXT NOT NULL, cree TEXT NOT NULL, modifie TEXT NOT NULL)");
const prepare = doublon.prepare;
doublon.prepare = (sql) => (/^PRAGMA table_info/.test(sql) ? prepare("SELECT 'id' AS name") : prepare(sql));
doublon.sqlite.exec("ALTER TABLE partenaires ADD COLUMN prenom TEXT NOT NULL DEFAULT ''");
oublierBasePartenaires();
let tolere = true;
try { await basePartenaires({ RECHERCHES: doublon }); } catch { tolere = false; }
cas("une colonne déjà ajoutée par une autre requête ne fait pas échouer", tolere
  && ["prenom", "nom", "email", "telephone", "societe", "notes"].every((c) => doublon.sqlite.prepare("PRAGMA table_info(partenaires)").all().some((x) => x.name === c)));
oublierBasePartenaires();

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
