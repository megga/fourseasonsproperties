// Les recherches des clients de Greg, le propriétaire et le partage d'un bien
// (gestion/clients.mjs), et la session fermée après 15 minutes sans activité
// (gestion/serveur.mjs).
//
// Ce qu'on garde : ces données ne vont jamais dans le dépôt (aucun commit),
// ne sont rangées que chiffrées dans R2, sous acces/, que le site ne sert pas ;
// un courtier ne voit que ses recherches et le privé de ses biens ; la
// correspondance suit la règle « plus ou moins » de la vitrine.
//
// Usage : node tests/gestion-clients.test.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash, signer, DUREE_SESSION, DUREE_SANS_FIN } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { biensPour, criteresDe, CLE_CLIENTS } = await import(pathToFileURL(path.join(SITE, "gestion", "clients.mjs")));
const { chiffresPrix, detailNombre, ecartBien } = await import(pathToFileURL(path.join(SITE, "gestion", "vitrine.mjs")));
const { fauxD1, fauxGithub, fauxR2, donneesDeTest, texteFige } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
const { ecartsFiche } = await import(pathToFileURL(path.join(SITE, "gestion", "notes-d1.mjs")));

const ORIGINE = "https://gestion.fourseasonsproperties.ch";
const MDP = "mot-de-passe-de-test";
const HASH = await fabriquerHash(MDP);
const CLE = "k".repeat(40);
const SECRET = "s".repeat(40);
const COMPTES = [
  { courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: HASH },
  { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: HASH },
];
const R2 = fauxR2();
const D1 = await fauxD1();
const env = (extra = {}) => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: SECRET, GESTION_GITHUB_TOKEN: "jeton",
  GESTION_ALIX_CLE: CLE, GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch, lea@fourseasonsproperties.ch",
  PHOTOS: R2, RECHERCHES: D1, ...extra,
  ASSETS: { fetch: (r) => new Response(`CONTENU:${new URL(r.url).pathname}`) },
});
const alix = (email = "gl@fourseasonsgroup.ch") => ({ Authorization: `Bearer ${CLE}`, "X-Gestion-Compte": email });
async function appel(chemin, { methode = "GET", entetes = alix(), corps, e = env() } = {}) {
  const r = await worker.fetch(new Request(ORIGINE + chemin, {
    method: methode,
    headers: { ...(corps ? { "Content-Type": "application/json" } : {}), ...entetes },
    body: corps ? JSON.stringify(corps) : undefined,
  }), e);
  return { status: r.status, corps: await r.json().catch(() => null), r };
}

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const github = fauxGithub(RACINE);
const donnees = JSON.parse(donneesDeTest(RACINE));
const GREG = "gregory-lyonnet";

// Un bien de Greg à prix connu, en vente, avec chambres et surface : la cible des recherches.
const cible = donnees.annonces.find((a) => a.courtier === GREG && a.transaction === "vente" && chiffresPrix(a.prix).montant
  && detailNombre(a, "Chambres") && detailNombre(a, "Surface habitable") && chiffresPrix(a.prix).devise === "CHF");
const prix = chiffresPrix(cible.prix).montant;
const familleCible = Object.entries((await import(pathToFileURL(path.join(SITE, "gestion", "vitrine.mjs")))).FAMILLES)
  .find(([, cats]) => cats.includes(cible.categorie))[0];
const deLea = donnees.annonces.find((a) => a.courtier === "lea-frossard");

// ── Les recherches ─────────────────────────────────────────────
console.log("Recherches clients");
const commits = () => github.commits.length;
const avant = commits();
const creee = await appel("/api/gestion/clients/recherches", { methode: "POST", corps: {
  client: { nom: "  Jeanne   Martin ", telephone: "+41 79 123 45 67", email: "Jeanne@Exemple.ch" },
  criteres: { transaction: "vente", communes: [cible.localite], types: [familleCible], budgetMin: Math.round(prix * 0.8), budgetMax: prix, devise: "CHF",
    chambres: detailNombre(cible, "Chambres"), surface: detailNombre(cible, "Surface habitable") },
  notes: "Rentrée 2027",
} });
const r1 = creee.corps?.recherche;
cas("une recherche se crée (nom nettoyé, e-mail en minuscules)", creee.status === 201 && r1.client.nom === "Jeanne Martin" && r1.client.email === "jeanne@exemple.ch" && /^r[0-9a-f]{10}$/.test(r1.id));
cas("le bien visé lui correspond", r1.biens.includes(cible.slug));
cas("aucun commit : rien ne va dans le dépôt", commits() === avant);
{
  // Greg, 22.11.2026 : les recherches dans leur propre base (D1), une colonne par donnée, plus dans R2.
  const ligne = D1.sqlite.prepare("SELECT * FROM recherches WHERE id = ?").get(r1.id);
  cas("rangée dans la base des recherches (D1), une colonne par donnée",
    ligne?.nom === "Jeanne Martin" && ligne.telephone === "+41 79 123 45 67" && ligne.vente_location === "vente" && ligne.statut === "active"
    && !R2.objets.has(CLE_CLIENTS));
}
{
  const servi = await worker.fetch(new Request(ORIGINE + "/gestion/images/acces%2Fclients.json", { headers: alix() }), env());
  cas("la gestion ne sert pas le fichier privé comme une image", !(await servi.text()).includes('"iv"'));
}

const sansNom = await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: " " }, criteres: {} } });
cas("sans nom de client, refusée", sansNom.status === 400 && /nom du client/.test(sansNom.corps.erreur));
const budget = await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "X" }, criteres: { budgetMin: 5000000, budgetMax: 3000000 } } });
cas("un minimum au-dessus du maximum, refusé", budget.status === 400 && /minimum/.test(budget.corps.erreur));
const mail = await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "X", email: "pas-un-mail" }, criteres: {} } });
cas("un e-mail invalide, refusé", mail.status === 400 && /e-mail/.test(mail.corps.erreur));

// Modifier : seuls les champs donnés changent.
const modif = await appel(`/api/gestion/clients/recherches/${r1.id}`, { methode: "PUT", corps: { criteres: { budgetMax: Math.round(prix * 0.5), budgetMin: null } } });
cas("modifier garde le client et les autres critères", modif.status === 200 && modif.corps.recherche.client.nom === "Jeanne Martin" && modif.corps.recherche.criteres.communes[0] === cible.localite);
cas("un budget bien plus bas : le bien ne correspond plus", !modif.corps.recherche.biens.includes(cible.slug));
await appel(`/api/gestion/clients/recherches/${r1.id}`, { methode: "PUT", corps: { criteres: { budgetMax: prix } } });

const biens = await appel(`/api/gestion/clients/recherches/${r1.id}/biens`);
cas("le matching donne les biens, avec prix, commune et slug", biens.status === 200 && biens.corps.biens.some((b) => b.slug === cible.slug && b.prix === cible.prix && b.localite === cible.localite));

// Les droits : Léa ne voit pas la recherche de Greg.
const lea = alix("lea@fourseasonsproperties.ch");
const listeLea = await appel("/api/gestion/clients", { entetes: lea });
cas("un courtier ne voit pas les recherches d'un autre", listeLea.status === 200 && !listeLea.corps.recherches.some((r) => r.id === r1.id));
cas("ni ne la lit, ni ne la modifie, ni ne la supprime",
  (await appel(`/api/gestion/clients/recherches/${r1.id}/biens`, { entetes: lea })).status === 404
  && (await appel(`/api/gestion/clients/recherches/${r1.id}`, { methode: "PUT", entetes: lea, corps: { notes: "x" } })).status === 404
  && (await appel(`/api/gestion/clients/recherches/${r1.id}`, { methode: "DELETE", entetes: lea })).status === 404);
const listeGreg = await appel("/api/gestion/clients");
cas("Greg (admin) la voit, avec ses biens", listeGreg.corps.recherches.some((r) => r.id === r1.id && r.biens.includes(cible.slug)));

{
  // La page d'un client montre tous ses biens (revue du 23.12.2026). `biens` reste à vingt : Alix y compare ses passages de
  // 8 h et de 18 h, et une liste d'un coup plus longue lui ferait annoncer à Greg des dizaines de « nouveaux » biens.
  const large = (await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "Très large" }, criteres: { transaction: "vente", devise: "CHF" } } })).corps.recherche;
  const attendus = biensPour(donnees, large.criteres).map((a) => a.slug);
  const lue = (await appel("/api/gestion/clients")).corps.recherches.find((r) => r.id === large.id);
  cas("tous les biens d'une recherche large, pour sa page", attendus.length > 40 && JSON.stringify(lue.tousLesBiens) === JSON.stringify(attendus) && JSON.stringify(large.tousLesBiens) === JSON.stringify(attendus));
  cas("les vingt premiers, et eux seuls, pour Alix", JSON.stringify(lue.biens) === JSON.stringify(attendus.slice(0, 20)));
  await appel(`/api/gestion/clients/recherches/${large.id}`, { methode: "DELETE" });
}

// ── La civilité (panneau d'Alix, lot 6) ──
console.log("La civilité d'un client");
{
  const greg = { Cookie: `mp_gestion=${await signer({ c: GREG, exp: Math.floor(Date.now() / 1000) + 600 }, SECRET)}` };
  const POST = "/api/gestion/clients/recherches";
  const ecrire = (client, id, entetes = greg) => appel(id ? `${POST}/${id}` : POST, { methode: id ? "PUT" : "POST", entetes, corps: { client } });
  const c = await ecrire({ nom: "Civilité Essai", civilite: "madame" });
  const id = c.corps?.recherche?.id;
  cas("civilite_rangee : « madame » est rendue", c.status === 201 && c.corps.recherche.client.civilite === "madame");
  cas("civilite_gardee : un formulaire sans civilité la garde", (await ecrire({ nom: "Civilité Essai", telephone: "+41 79 000 11 11" }, id)).corps.recherche.client.civilite === "madame");
  cas("civilite_invalide : « mme » ne change rien", (await ecrire({ civilite: "mme" }, id)).corps.recherche.client.civilite === "madame"
    && !("civilite" in (await ecrire({ nom: "Civilité Invalide", civilite: "mme" })).corps.recherche.client));
  const [liste, une, ecrite] = [await appel("/api/gestion/clients"), await appel(`${POST}/${id}/biens`), await ecrire({ civilite: "monsieur" }, id, alix())];
  cas("civilite_cachee_a_alix : ni dans la liste, ni dans une recherche seule, ni après une écriture", liste.corps.recherches.some((r) => r.id === id)
    && !JSON.stringify([liste.corps, une.corps, ecrite.corps]).includes("civilite") && une.status === 200 && ecrite.status === 200);
  const relue = (await appel("/api/gestion/clients", { entetes: greg })).corps.recherches.find((r) => r.id === id);
  cas("…et une écriture d'Alix ne la change pas", relue.client.civilite === "madame");
  const retiree = await ecrire({ civilite: null }, id);
  cas("sans_civilite_meme_reponse : retirée, la clé disparaît", retiree.status === 200
    && JSON.stringify(Object.keys(retiree.corps.recherche.client)) === JSON.stringify(["nom", "prenom", "telephone", "email", "direct", "apporteur"]));
}

// ── Le champ notes des recherches (étape 2 de l'espace Notes) ──
console.log("Le champ notes des recherches");
{
  const greg = { Cookie: `mp_gestion=${await signer({ c: GREG, exp: Math.floor(Date.now() / 1000) + 600 }, SECRET)}` };
  const POST = "/api/gestion/clients/recherches";
  const fiche = (rid) => D1.sqlite.prepare("SELECT * FROM notes WHERE id = ?").get("f" + rid);
  const duClient = (rid) => D1.sqlite.prepare(`SELECT * FROM notes WHERE id IN (SELECT note FROM notes_liens WHERE genre = 'client' AND cible = ? AND par = 'fiche')
    ORDER BY rev`).all(rid);
  const copie = (rid) => D1.sqlite.prepare("SELECT notes FROM recherches WHERE id = ?").get(rid).notes;
  const sequence = () => D1.sqlite.prepare("SELECT n FROM notes_sequence WHERE id = 1").get().n;
  const sansEcart = async () => (await ecartsFiche(D1)).length === 0;

  // Depuis la gestion : la note de la fiche.
  const g = await appel(POST, { methode: "POST", entetes: greg, corps: { client: { nom: "Notes Gestion" }, notes: "  Préfère le calme  " } });
  const gid = g.corps?.recherche?.id;
  const f1 = gid && fiche(gid);
  cas("gestion, POST : notes devient la note de la fiche (épinglée, liée au client), et la recherche rendue montre la copie", g.status === 201
    && f1?.texte === "Préfère le calme" && f1.fiche_de === gid && f1.origine === "gestion" && f1.auteur === GREG && !!f1.epinglee_le && f1.courtier === GREG
    && g.corps.recherche.notes === "Préfère le calme" && copie(gid) === "Préfère le calme" && duClient(gid).length === 1 && await sansEcart());
  const p1 = await appel(`${POST}/${gid}`, { methode: "PUT", entetes: greg, corps: { notes: "Veut un garage" } });
  cas("gestion, PUT : le texte de la note de la fiche est remplacé, sans nouvelle note", p1.status === 200 && fiche(gid).texte === "Veut un garage"
    && fiche(gid).version === f1.version + 1 && p1.corps.recherche.notes === "Veut un garage" && duClient(gid).length === 1 && await sansEcart());
  const sP = sequence();
  const p2 = await appel(`${POST}/${gid}`, { methode: "PUT", entetes: greg, corps: { suivi: { statut: "en-attente" } } });
  cas("un PUT sans notes ne touche pas aux notes", p2.status === 200 && sequence() === sP && p2.corps.recherche.notes === "Veut un garage");
  const p3 = await appel(`${POST}/${gid}`, { methode: "PUT", entetes: greg, corps: { notes: "  " } });
  cas("gestion, texte vide : la note de la fiche va à la corbeille, la fiche montre ''", p3.status === 200 && !!fiche(gid).supprimee_le
    && p3.corps.recherche.notes === "" && copie(gid) === "" && await sansEcart());
  const p4 = await appel(`${POST}/${gid}`, { methode: "PUT", entetes: greg, corps: { notes: "De retour" } });
  cas("…un texte la sort de la corbeille", p4.status === 200 && !fiche(gid).supprimee_le && p4.corps.recherche.notes === "De retour" && await sansEcart());
  const gv = await appel(POST, { methode: "POST", entetes: greg, corps: { client: { nom: "Sans notes" }, notes: "" } });
  const gs = await appel(POST, { methode: "POST", entetes: greg, corps: { client: { nom: "À supprimer" }, notes: "Note qui part" } });
  const gsid = gs.corps.recherche.id;
  const gsd = await appel(`${POST}/${gsid}`, { methode: "DELETE", entetes: greg });
  cas("la recherche supprimée : la note de sa fiche va à la corbeille, son lien se détache", gsd.status === 200 && !!fiche(gsid)?.supprimee_le
    && D1.sqlite.prepare("SELECT detache_le FROM notes_liens WHERE note = ?").get("f" + gsid)?.detache_le != null && await sansEcart());
  cas("gestion, POST avec des notes vides : aucune note", gv.status === 201 && !fiche(gv.corps.recherche.id) && duClient(gv.corps.recherche.id).length === 0);

  // Depuis Alix : une nouvelle note liée au client, la fiche intacte.
  const a = await appel(POST, { methode: "POST", corps: { client: { nom: "Notes Alix" }, notes: "Cherche un jardin" } });
  const aid = a.corps?.recherche?.id;
  const na = aid ? duClient(aid) : [];
  cas("Alix, POST : une nouvelle note liée au client (whatsapp_texte, alix, non épinglée), sans note de la fiche", a.status === 201 && !fiche(aid)
    && na.length === 1 && na[0].id.startsWith("n") && na[0].texte === "Cherche un jardin" && na[0].origine === "whatsapp_texte" && na[0].auteur === "alix"
    && na[0].modifie_par === "alix" && !na[0].epinglee_le && !na[0].fiche_de && na[0].courtier === GREG
    && a.corps.recherche.notes === "" && copie(aid) === "" && await sansEcart());
  const fAvant = fiche(gid);
  const ap = await appel(`${POST}/${gid}`, { methode: "PUT", corps: { notes: "Le client a vendu son appartement" } });
  const nouvelles = duClient(gid).filter((n) => n.id !== "f" + gid);
  cas("Alix, PUT : une nouvelle note à côté de la note de la fiche, qui ne change pas", ap.status === 200 && nouvelles.length === 1
    && nouvelles[0].texte === "Le client a vendu son appartement" && nouvelles[0].origine === "whatsapp_texte" && nouvelles[0].auteur === "alix"
    && JSON.stringify(fiche(gid)) === JSON.stringify(fAvant) && ap.corps.recherche.notes === "De retour" && copie(gid) === "De retour" && await sansEcart());
  const rejeu = await appel(`${POST}/${gid}`, { methode: "PUT", corps: { notes: "  Le client a vendu son appartement " } });
  const rejeuPost = await appel(`${POST}/${aid}`, { methode: "PUT", corps: { notes: "Cherche un jardin" } });
  cas("Alix rejouée (même texte, même recherche) : aucune note de plus", rejeu.status === 200 && rejeuPost.status === 200
    && duClient(gid).length === 2 && duClient(aid).length === 1);
  const ailleurs = await appel(`${POST}/${gv.corps.recherche.id}`, { methode: "PUT", corps: { notes: "Cherche un jardin" } });
  cas("le même texte sur une autre recherche : une note pour celle-ci", ailleurs.status === 200 && duClient(gv.corps.recherche.id).length === 1);
  const sVide = sequence();
  const alixVide = await appel(`${POST}/${gid}`, { methode: "PUT", corps: { notes: "" } });
  cas("Alix avec un texte vide : rien, la note de la fiche reste", alixVide.status === 200 && sequence() === sVide && !fiche(gid).supprimee_le && copie(gid) === "De retour");
  const liste = (await appel(`/api/gestion/notes?client=${gid}`, { entetes: greg })).corps?.notes || [];
  cas("l'espace Notes trouve les deux par le client, la note de la fiche en tête", liste.length === 2 && liste[0].id === "f" + gid && liste[1].auteur === "alix");

  // Ce qu'un visiteur inconnu a dit de sa recherche, transmis par Alix : une note d'auteur « visiteur ».
  const v = await appel(POST, { methode: "POST", corps: { client: { nom: "Visiteur" }, notes: "Veut une vue lac", notes_de: "visiteur" } });
  const vid = v.corps?.recherche?.id;
  const nv = vid ? duClient(vid) : [];
  cas("Alix, POST avec notes_de visiteur : une note d'auteur visiteur, le reste comme pour Alix", v.status === 201 && !fiche(vid)
    && nv.length === 1 && nv[0].texte === "Veut une vue lac" && nv[0].auteur === "visiteur" && nv[0].origine === "whatsapp_texte"
    && !nv[0].epinglee_le && !nv[0].fiche_de && nv[0].courtier === GREG && nv[0].cle === `${GREG}:fiche-alix:visiteur:${vid}:${nv[0].cle.split(":").at(-1)}`
    && await sansEcart());
  const vRejeu = await appel(`${POST}/${vid}`, { methode: "PUT", corps: { notes: "Veut une vue lac", notes_de: "visiteur" } });
  cas("Alix, PUT avec notes_de visiteur rejoué : aucune note de plus", vRejeu.status === 200 && duClient(vid).length === 1);
  const vDAlix = await appel(`${POST}/${vid}`, { methode: "PUT", corps: { notes: "Veut une vue lac" } });
  const deux = duClient(vid);
  cas("le même texte, d'Alix cette fois, sur la même recherche : une seconde note, d'auteur alix, à la clé distincte", vDAlix.status === 200
    && deux.length === 2 && deux.filter((n) => n.auteur === "alix").length === 1 && deux.filter((n) => n.auteur === "visiteur").length === 1
    && new Set(deux.map((n) => n.cle)).size === 2 && deux.find((n) => n.auteur === "alix").cle.startsWith(`${GREG}:fiche-alix:${vid}:`));
  const vAutre = await appel(`${POST}/${vid}`, { methode: "PUT", corps: { notes: "Pas de rez", notes_de: "quelqu'un" } });
  cas("une autre valeur de notes_de : ignorée, la note est d'Alix", vAutre.status === 200 && duClient(vid).find((n) => n.texte === "Pas de rez")?.auteur === "alix");
  const fVis = fiche(gid);
  const gVis = await appel(`${POST}/${gid}`, { methode: "PUT", entetes: greg, corps: { notes: "De retour", notes_de: "visiteur" } });
  cas("hors Alix, notes_de est ignoré : la note de la fiche reste de Greg", gVis.status === 200 && fiche(gid).auteur === GREG
    && fiche(gid).texte === "De retour" && fiche(gid).auteur === fVis.auteur && !duClient(gid).some((n) => n.auteur === "visiteur"));

  // 100 000 caractères au plus, refus avant toute écriture.
  const nRecherches = () => D1.sqlite.prepare("SELECT count(*) n FROM recherches").get().n;
  const sL = sequence(), rL = nRecherches(), modifieAvant = D1.sqlite.prepare("SELECT modifie FROM recherches WHERE id = ?").get(gid).modifie;
  const long = "x".repeat(100001);
  const lg = await appel(`${POST}/${gid}`, { methode: "PUT", entetes: greg, corps: { notes: long, suivi: { statut: "suspendue" } } });
  const la = await appel(POST, { methode: "POST", corps: { client: { nom: "Trop long" }, notes: long } });
  cas("100 001 caractères : 400, ni la recherche ni les notes ne changent", lg.status === 400 && la.status === 400 && /100 000 caractères/.test(lg.corps.erreur)
    && la.corps.erreur === lg.corps.erreur && sequence() === sL && nRecherches() === rL && fiche(gid).texte === "De retour"
    && D1.sqlite.prepare("SELECT modifie, statut FROM recherches WHERE id = ?").get(gid).modifie === modifieAvant);
  const juste = await appel(`${POST}/${gid}`, { methode: "PUT", entetes: greg, corps: { notes: "é".repeat(100000) } });
  cas("100 000 caractères (accentués) passent, sans coupe", juste.status === 200 && [...fiche(gid).texte].length === 100000 && juste.corps.recherche.notes === "é".repeat(100000)
    && await sansEcart());
  cas("aucune coupe à 2 000 : 3 000 caractères d'Alix se gardent entiers", (await appel(`${POST}/${aid}`, { methode: "PUT", corps: { notes: "y".repeat(3000) } })).status === 200
    && duClient(aid).some((n) => n.texte === "y".repeat(3000)));
  cas("au bout : aucun écart entre les fiches et leurs notes", await sansEcart());
}

// ── Le propriétaire et le partage ─────────────────────────────
console.log("Propriétaire et partage");
const proprio = await appel(`/api/gestion/annonces/${cible.slug}/prive`, { methode: "PUT", corps: {
  proprietaire: { nom: "Famille Dupraz", telephone: "+41 22 700 00 00", email: "dupraz@exemple.ch", adresse: "Chemin des Hauts 3\n1223 Cologny", note: "Rappeler en janvier" },
} });
cas("le propriétaire s'enregistre (adresse sur deux lignes)", proprio.status === 200 && proprio.corps.proprietaire.nom === "Famille Dupraz" && proprio.corps.proprietaire.adresse === "Chemin des Hauts 3\n1223 Cologny");
cas("en direct par défaut", proprio.corps.partage.mode === "direct");
cas("la recherche de Jeanne y figure", proprio.corps.recherches.some((r) => r.id === r1.id && r.client.nom === "Jeanne Martin"));
const partage = await appel(`/api/gestion/annonces/${cible.slug}/prive`, { methode: "PUT", corps: { partage: { mode: "partage", agence: "Riviera Immobilier", agent: "Marc Dupont", contact: "+41 79 555 01 01" } } });
cas("partagé avec une agence, le propriétaire reste", partage.status === 200 && partage.corps.partage.agence === "Riviera Immobilier" && partage.corps.proprietaire.nom === "Famille Dupraz");
// La commission reçue sur le bien (Greg, 22.11.2026) : un pourcentage, ou inconnue.
const commission = await appel(`/api/gestion/annonces/${cible.slug}/prive`, { methode: "PUT", corps: { commission: "2,5" } });
cas("la commission s'enregistre en pour cent, le reste demeure", commission.status === 200 && commission.corps.commission === 2.5 && commission.corps.partage.agence === "Riviera Immobilier");
cas("une commission illisible est refusée", (await appel(`/api/gestion/annonces/${cible.slug}/prive`, { methode: "PUT", corps: { commission: "beaucoup" } })).status === 400
  && (await appel(`/api/gestion/annonces/${cible.slug}/prive`, { methode: "PUT", corps: { commission: "150" } })).status === 400);
cas("vide, elle redevient inconnue", (await appel(`/api/gestion/annonces/${cible.slug}/prive`, { methode: "PUT", corps: { commission: "" } })).corps.commission === null);
await appel(`/api/gestion/annonces/${cible.slug}/prive`, { methode: "PUT", corps: { commission: 3 } });
cas("partagé sans dire avec qui, refusé", (await appel(`/api/gestion/annonces/${cible.slug}/prive`, { methode: "PUT", corps: { partage: { mode: "partage" } } })).status === 400);
const lu = await appel(`/api/gestion/annonces/${cible.slug}/prive`);
cas("se relit", lu.corps.partage.agent === "Marc Dupont" && lu.corps.proprietaire.telephone === "+41 22 700 00 00" && lu.corps.commission === 3);
cas("la note sur le propriétaire se garde", lu.corps.proprietaire.note === "Rappeler en janvier");
cas("aucun commit, et la donnée publique n'en sait rien", commits() === avant && !JSON.stringify(github.donnees()).includes("Dupraz") && !JSON.stringify(github.donnees()).includes("Riviera"));
cas("un courtier ne lit pas le privé d'un bien qui n'est pas le sien",
  (await appel(`/api/gestion/annonces/${cible.slug}/prive`, { entetes: lea })).status === 403);
cas("ni ne l'écrit", (await appel(`/api/gestion/annonces/${cible.slug}/prive`, { methode: "PUT", entetes: lea, corps: { proprietaire: { nom: "X" } } })).status === 403);
cas("mais lit celui du sien", deLea ? (await appel(`/api/gestion/annonces/${deLea.slug}/prive`, { entetes: lea })).status === 200 : true);
cas("dans la liste, Léa n'a pas le privé des biens de Greg", !(cible.slug in listeLea.corps.biens) && !("Dupraz" in (await appel("/api/gestion/clients", { entetes: lea })).corps.biens));
cas("Greg l'a", (await appel("/api/gestion/clients")).corps.biens[cible.slug].proprietaire.nom === "Famille Dupraz");
cas("une annonce inconnue : 404", (await appel("/api/gestion/annonces/inconnue-xyz/prive")).status === 404);
cas("sans R2 : 503, rien d'écrit ailleurs", (await appel("/api/gestion/clients", { e: env({ PHOTOS: undefined }) })).status === 503);
{
  // Un autre secret ne déchiffre pas : la lecture échoue, et rien n'est écrasé.
  const avantOctets = R2.objets.get(CLE_CLIENTS).octets;
  let refuse;
  try {
    refuse = (await appel(`/api/gestion/annonces/${cible.slug}/prive`, { methode: "PUT", corps: { proprietaire: { nom: "Y" } }, e: env({ GESTION_SECRET: "t".repeat(40) }) })).status >= 500;
  } catch {
    refuse = true;
  }
  cas("un autre secret ne lit pas le fichier, et ne l'écrase pas", refuse && R2.objets.get(CLE_CLIENTS).octets === avantOctets);
}

// La règle « plus ou moins ».
{
  const c = (o) => criteresDe(o).c;
  const z = { annonces: [cible] };
  cas("dans la fourchette (90 % du minimum, 110 % du maximum)", biensPour(z, c({ budgetMin: Math.round(prix / 0.95), budgetMax: Math.round(prix / 0.95) * 2 })).length === 1
    && biensPour(z, c({ budgetMax: Math.round(prix / 1.05) })).length === 1);
  cas("au-delà, non", biensPour(z, c({ budgetMax: Math.round(prix / 1.2) })).length === 0 && biensPour(z, c({ budgetMin: Math.round(prix / 0.8) })).length === 0);
  cas("une autre devise, non", biensPour(z, c({ budgetMax: prix, devise: "EUR" })).length === 0);
  cas("une autre commune, non ; une zone dans le nom, oui", biensPour(z, c({ communes: ["Zermatt"] })).length === 0
    && biensPour(z, c({ communes: [cible.localite.slice(0, 5)] })).length === 1);
  // Match et les biens d'une recherche : pas une chambre de moins (Greg, 18.12.2026) ; la vitrine en tolère toujours une.
  const ch = detailNombre(cible, "Chambres");
  cas("les chambres demandées passent, une de moins non", biensPour(z, c({ chambres: ch })).length === 1 && biensPour(z, c({ chambres: ch + 1 })).length === 0);
  // La fourchette (Greg, 21.12.2026 : « 5/6 ») : ni moins que le minimum, ni plus que le maximum.
  cas("dans la fourchette de chambres, oui", biensPour(z, c({ chambres: ch - 1, chambresMax: ch })).length === 1 && biensPour(z, c({ chambres: ch, chambresMax: ch + 1 })).length === 1);
  cas("au-dessus du maximum, non", biensPour(z, c({ chambres: ch - 2, chambresMax: ch - 1 })).length === 0 && biensPour(z, c({ chambresMax: ch - 1 })).length === 0);
  cas("un maximum sous le minimum est refusé", criteresDe({ chambres: 6, chambresMax: 5 }).erreurs.length === 1 && criteresDe({ chambres: 5, chambresMax: 60 }).erreurs.length === 1);
  cas("la vitrine garde sa marge d'une chambre", ecartBien(cible, { chambres: ch + 1 }) != null && ecartBien(cible, { chambres: ch + 2 }) == null);
  cas("location ne trouve pas une vente", biensPour(z, c({ transaction: "location" })).length === 0);
  cas("les masqués n'en sont jamais", biensPour({ annonces: [], masquees: [cible] }, c({})).length === 0);

  // Les critères de Greg (16.11.2026) : salles de bains, terrain, piscine, vue, mitoyen.
  const k = c({ sdb: "3", terrain: "1200", piscine: true, vue: "Dégagée", mitoyen: false, types: ["immeuble", "inconnu"] });
  cas("les nouveaux critères se gardent, nettoyés", k.sdb === 3 && k.terrain === 1200 && k.piscine === true && k.vue === "degagee"
    && k.mitoyen === false && k.types.join() === "immeuble" && c({ vue: "jardin", piscine: "oui" }).vue === null && c({ piscine: "oui" }).piscine === null);
  const bien = (o) => ({ ...cible, details: [["Salles de bains", "3"], ["Surface du terrain", "1’500 m²"]], equipements: [], titre: "Villa", accroche: "", description: [], en: {}, categorie: "Villa", ...o });
  const un = (a, o) => biensPour({ annonces: [a] }, c(o)).length === 1;
  cas("salles de bains : une de moins passe, deux non", un(bien(), { sdb: 4 }) && !un(bien(), { sdb: 5 }));
  cas("terrain : 85 % passe, moins non", un(bien(), { terrain: 1700 }) && !un(bien(), { terrain: 2000 }));
  cas("piscine : l'équipement ou le texte", !un(bien(), { piscine: true }) && un(bien({ equipements: ["pool"] }), { piscine: true })
    && un(bien({ accroche: "Une piscine chauffée." }), { piscine: true }));
  cas("vue : lue dans les textes", !un(bien(), { vue: "mer" }) && un(bien({ titre: "Villa avec vue sur la mer" }), { vue: "mer" })
    && un(bien({ titre: "Chalet, vue sur les Alpes" }), { vue: "montagne" }) && un(bien({ titre: "Villa face au lac" }), { vue: "lac" }));
  cas("pas mitoyen : la maison de ville et le texte écartent", un(bien(), { mitoyen: false }) && !un(bien({ categorie: "Maison de ville" }), { mitoyen: false })
    && !un(bien({ accroche: "Maison mitoyenne." }), { mitoyen: false }) && un(bien({ accroche: "Maison mitoyenne." }), { mitoyen: true }));
  cas("mitoyen : ni la description du quartier, ni « non mitoyenne », ni l'anglais « terraced »",
    un(bien({ description: ["Un quartier où se mêlent villas et maisons mitoyennes."] }), { mitoyen: false })
    && un(bien({ accroche: "Villa non mitoyenne, au calme." }), { mitoyen: false }) && un(bien({ accroche: "Terraced gardens." }), { mitoyen: false }));
  cas("vue dégagée et piscine : lues aussi dans les détails", un(bien({ details: [["Vue dégagée", "Oui"]] }), { vue: "degagee" })
    && un(bien({ details: [["Piscine", "Oui"]] }), { piscine: true }) && !un(bien({ details: [["Piscine", "Non"]] }), { piscine: true }));
  {
    const vraies = JSON.parse(texteFige(RACINE)).annonces;
    const ecartees = new Set(vraies.filter((a) => !biensPour({ annonces: [a] }, c({ mitoyen: false })).length).map((a) => a.slug));
    // Les quatre villas indépendantes écartées avant la relecture du 16.11.2026 ; les maisons de ville le restent.
    cas("sur les vraies annonces, « pas mitoyen » garde les villas indépendantes et écarte les maisons de ville",
      ["marbella-villa-martina", "marbella-the-ridge", "marbella-villa-olie", "perroy-propriete-vue-panoramique"].every((s) => !ecartees.has(s))
      && ["marbella-casa-tulu", "cologny-villas-serenity-face-au-lac"].every((s) => ecartees.has(s)));
  }
  cas("chalet : un type de bien de la famille des maisons, qu'une recherche de chalet ou de villa trouve (Greg, 21.12.2026)",
    un(bien({ categorie: "Chalet" }), { types: ["chalet"] }) && un(bien({ categorie: "Chalet" }), { types: ["villa"] }) && !un(bien({ categorie: "Chalet" }), { types: ["appartement"] }));
  cas("immeuble : sa propre famille", un(bien({ categorie: "Immeuble" }), { types: ["immeuble"] }) && !un(bien(), { types: ["immeuble"] }));
}

const supprimee = await appel(`/api/gestion/clients/recherches/${r1.id}`, { methode: "DELETE" });
cas("la recherche se supprime", supprimee.status === 200 && !(await appel("/api/gestion/clients")).corps.recherches.some((r) => r.id === r1.id));

// ── La session : 15 minutes, 30 jours pour Greg ───────────────────────────────────
console.log("Session");
const connexion = await worker.fetch(new Request(ORIGINE + "/gestion/connexion", { method: "POST", body: new URLSearchParams({ email: "gl@fourseasonsgroup.ch", pass: MDP }) }), env());
const setCookie = connexion.headers.get("Set-Cookie") || "";
cas("le cookie de Greg dure 30 jours : plus de déconnexion pour inactivité", DUREE_SANS_FIN === 2592000 && /Max-Age=2592000\b/.test(setCookie));
{
  const lea = await worker.fetch(new Request(ORIGINE + "/gestion/connexion", { method: "POST", body: new URLSearchParams({ email: "lea@fourseasonsproperties.ch", pass: MDP }) }), env());
  const cookieLea = (lea.headers.get("Set-Cookie") || "").split(";")[0];
  cas("les autres comptes gardent 15 minutes", DUREE_SESSION === 900 && /Max-Age=900\b/.test(lea.headers.get("Set-Cookie") || ""));
  const s = await worker.fetch(new Request(ORIGINE + "/gestion/session", { headers: { Cookie: cookieLea } }), env());
  cas("la session dit sa durée à l'application", (await s.json()).duree === 900);
}
const cookie = setCookie.split(";")[0];
const suite = await worker.fetch(new Request(ORIGINE + "/api/gestion/clients", { headers: { Cookie: cookie } }), env());
cas("chaque requête de la session la prolonge", suite.status === 200 && /mp_gestion=.+Max-Age=2592000/.test(suite.headers.get("Set-Cookie") || ""));
const signal = await worker.fetch(new Request(ORIGINE + "/gestion/session", { headers: { Cookie: cookie } }), env());
cas("l'activité de la page (/gestion/session) la prolonge aussi", (await signal.json()).duree === 2592000 && /Max-Age=2592000/.test(signal.headers.get("Set-Cookie") || ""));
const vieux = `mp_gestion=${await signer({ c: GREG, exp: Math.floor(Date.now() / 1000) - 1 }, SECRET)}`;
const expire = await worker.fetch(new Request(ORIGINE + "/api/gestion/clients", { headers: { Cookie: vieux } }), env());
cas("une session échue : l'API répond 401", expire.status === 401 && !expire.headers.get("Set-Cookie"));
const page = await worker.fetch(new Request(ORIGINE + "/gestion/", { headers: { Cookie: vieux } }), env());
cas("et la gestion renvoie à la connexion", page.status === 303 && page.headers.get("Location") === "/gestion/connexion");
const sortie = await worker.fetch(new Request(ORIGINE + "/gestion/deconnexion", { method: "POST", headers: { Cookie: cookie } }), env());
cas("se déconnecter (posté) efface le stockage du navigateur, pas les cookies", sortie.status === 303 && sortie.headers.get("Clear-Site-Data") === '"storage"');
const inactif = await worker.fetch(new Request(ORIGINE + "/gestion/deconnexion", { headers: { Cookie: cookie } }), env());
cas("la fin pour inactivité (GET) garde les brouillons", inactif.status === 303 && !inactif.headers.get("Clear-Site-Data"));
cas("Alix n'a pas de cookie : aucune session prolongée", !(await worker.fetch(new Request(ORIGINE + "/api/gestion/clients", { headers: alix() }), env())).headers.get("Set-Cookie"));

// Une recherche saisie dans la gestion est signalée à Alix (socle, /site/<client>/recherche) ; les siennes ne le sont pas.
console.log("Le signal d'une recherche nouvelle à Alix");
{
  const SOCLE = { SOCLE_URL: "https://porte.socle.test", SOCLE_SITE_CLE: "c".repeat(40) };
  const vrai = globalThis.fetch, erreur = console.error;
  const vers = [];
  let reponse = async () => new Response("{}", { status: 202 });
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://porte.socle.test/")) return vrai(url, init);
    vers.push({ url: String(url), init, corps: JSON.parse(init.body) });
    return reponse();
  };
  console.error = () => {};
  const apres = [];
  const ctx = { waitUntil: (p) => apres.push(p) };
  const creerRecherche = async (entetes, nom) => {
    const r = await worker.fetch(new Request(ORIGINE + "/api/gestion/clients/recherches", {
      method: "POST", headers: { "Content-Type": "application/json", ...entetes },
      body: JSON.stringify({ client: { nom }, criteres: { transaction: "vente" } }),
    }), env(SOCLE), ctx);
    await Promise.all(apres.splice(0));
    return { status: r.status, corps: await r.json().catch(() => null) };
  };
  try {
    const gestion = await creerRecherche({ Cookie: cookie, Origin: ORIGINE }, "Signal Gestion");
    const v = vers[0];
    cas("une recherche créée dans la gestion est signalée après la réponse : POST /site/<client>/recherche {recherche}, la clé du site, sans redirection",
      gestion.status === 201 && vers.length === 1 && v.url === "https://porte.socle.test/site/four-seasons-properties/recherche"
      && JSON.stringify(v.corps) === JSON.stringify({ recherche: gestion.corps.recherche.id })
      && v.init.headers.authorization === `Bearer ${"c".repeat(40)}` && v.init.redirect === "manual");
    vers.splice(0);
    const parAlix = await creerRecherche(alix(), "Signal Alix");
    cas("une recherche créée par Alix n'est pas signalée", parAlix.status === 201 && !vers.length);
    reponse = async () => { throw new Error("socle en panne"); };
    const panne = await creerRecherche({ Cookie: cookie, Origin: ORIGINE }, "Signal Panne");
    cas("un socle en panne ne fait pas échouer la création", panne.status === 201);
    for (const r of [gestion, parAlix, panne]) if (r.corps?.recherche?.id) await worker.fetch(new Request(ORIGINE + `/api/gestion/clients/recherches/${r.corps.recherche.id}`, { method: "DELETE", headers: { Cookie: cookie, Origin: ORIGINE } }), env());
  } finally {
    globalThis.fetch = vrai;
    console.error = erreur;
  }
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
