// Les envois (lot 5, Greg, 21.12.2026) : la saisie à la main, la relance quatre jours après un envoi sans retour, le
// rappel choisi, leur trajet jusqu'à Alix par les rappels des notes (gestion/envois.mjs), et la migration des colonnes.
//
// Usage : node tests/gestion-envois.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const { gestion, fabriquerHash, signer } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { base: baseRecherches, oublierBase } = await import(pathToFileURL(path.join(SITE, "gestion", "recherches-d1.mjs")));
const { jourPlus, neufHeures, quandRelance, relancesVoulues, synchroniser, texteRelance } = await import(pathToFileURL(path.join(SITE, "gestion", "envois.mjs")));
const { lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));
const { fauxD1, fauxGithub, fauxR2 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const GREG = "gregory-lyonnet", CLE = "k".repeat(40);
const D1 = await fauxD1();
const github = fauxGithub(RACINE);
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: GREG, email: "gl@fourseasonsgroup.ch", role: "admin", hash: await fabriquerHash("mot-de-passe-de-test") },
    { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: await fabriquerHash("mot-de-passe-de-test") }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GESTION_ALIX_CLE: CLE, GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch",
  PHOTOS: fauxR2(), RECHERCHES: D1, SOCLE_URL: "https://porte.socle.test", SOCLE_SITE_CLE: "c".repeat(40),
  ASSETS: { fetch: (r) => new Response(`CONTENU:${new URL(r.url).pathname}`) },
};
const AVEC = lireClient("fourseasons").modules;
const SANS = AVEC.filter((m) => m !== "envois");
// Le module n'est ouvert qu'aux comptes de sa liste (gestion/envois-comptes.mjs).
const OUVERTS = [GREG, "lea-frossard"];
await env.PHOTOS.put("acces/envois-comptes.json", JSON.stringify({ comptes: OUVERTS }));
const cookieDe = async (c) => `mp_gestion=${await signer({ c, exp: Math.floor(Date.now() / 1000) + 600 }, "s".repeat(40))}`;
const cookie = await cookieDe(GREG), cookieLea = await cookieDe("lea-frossard");
const ALIX = { Authorization: `Bearer ${CLE}`, "X-Gestion-Compte": "gl@fourseasonsgroup.ch" };

// Le socle : chaque signal reçu, sans réseau.
const vrai = globalThis.fetch, signaux = [];
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith("https://porte.socle.test/")) return vrai(url, init);
  signaux.push({ url: String(url), corps: JSON.parse(init.body) });
  return new Response("{}", { status: 202 });
};
const apres = [];
async function appel(methode, route, corps, { modules = AVEC, alix = false, lea = false } = {}) {
  const r = await gestion(new Request("https://gestion.fourseasonsproperties.ch/api/gestion" + route, {
    method: methode,
    headers: { ...(alix ? ALIX : { Cookie: lea ? cookieLea : cookie, Origin: "https://gestion.fourseasonsproperties.ch" }), ...(corps ? { "Content-Type": "application/json" } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  }), env, { modules, attendre: (p) => apres.push(p) });
  // Ce qui part après la réponse peut en lancer d'autres (le rattrapage, puis ses signaux).
  while (apres.length) await Promise.all(apres.splice(0));
  return { status: r.status, corps: await r.json().catch(() => null) };
}
const jour = (n = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(Date.now() + n * 864e5));
const noteDe = (envoi) => D1.sqlite.prepare("SELECT n.* FROM notes n JOIN envois e ON e.note = n.id WHERE e.id = ?").get(envoi);
const lue = async (id) => (await appel("GET", "/notes/" + id)).corps?.note;
const notesSignalees = () => signaux.splice(0).map((s) => s.corps.note);
const annonces = github.donnees().annonces.filter((a) => a.courtier === GREG && a.titre && !a.prive);
const bien = annonces[0], autre = annonces[1];
const compte = (sql, ...v) => D1.sqlite.prepare(sql).get(...v).n;
const etatNote = (id) => D1.sqlite.prepare("SELECT * FROM notes WHERE id = ?").get(id);
const config = (modules = AVEC) => ({ modules: new Set(modules), comptesEnvois: new Set(modules.includes("envois") ? OUVERTS : []) });
const { base: laBase } = await import(pathToFileURL(path.join(SITE, "gestion", "recherches-d1.mjs")));

console.log("L'heure de la relance");
cas("9 h à Genève : 8 h UTC en hiver, 7 h en été", neufHeures("2026-12-25") === "2026-12-25T08:00Z" && neufHeures("2027-07-01") === "2027-07-01T07:00Z");
cas("quatre jours après l'envoi, sauf un rappel choisi", jourPlus("2026-12-29", 4) === "2027-01-02"
  && quandRelance({ envoye: "2026-12-21", retour: "" }, Date.parse("2026-12-21T12:00Z")) === "2026-12-25T08:00Z"
  && quandRelance({ envoye: "2026-12-21", rappel: "2026-12-23", retour: "" }, Date.parse("2026-12-21T12:00Z")) === "2026-12-23T08:00Z");
cas("ni après un retour, ni après « Répondu » sans texte, ni à une heure passée", quandRelance({ envoye: "2026-12-21", retour: "Intéressé" }, Date.parse("2026-12-21T12:00Z")) === null
  && quandRelance({ envoye: "2026-12-21", retour: "", repondu: "2026-12-22" }, Date.parse("2026-12-21T12:00Z")) === null
  && quandRelance({ envoye: "2026-12-01", retour: "" }, Date.parse("2026-12-21T12:00Z")) === null);
cas("le texte : le client par son marqueur, le bien par son titre en clair", texteRelance("r0123456789", { slug: "villa-x" }, "Villa X") === "Relancer @[client:r0123456789] pour Villa X"
  && texteRelance("r0123456789", { slug: "", reference: "GE-12" }) === "Relancer @[client:r0123456789] pour GE-12");
cas("une référence tapée ne porte ni marqueur ni balise", texteRelance("r0123456789", { reference: "@[client:r9999999999] <b>{x}</b> `y`" }) === "Relancer @[client:r0123456789] pour client:r9999999999 b x /b y");
const voulu = relancesVoulues({ statut: "active", envois: [{ id: 1, slug: "a", envoye: "2026-12-20", retour: "" }, { id: 2, slug: "a", envoye: "2026-12-21", retour: "" },
  { id: 3, slug: "", reference: "GE 1", envoye: "2026-12-21", retour: "" }, { id: 4, slug: "", reference: "ge  1", envoye: "2026-12-19", retour: "" }] }, Date.parse("2026-12-21T12:00Z"));
cas("une seule relance par bien et par client : la plus récente", voulu.get(1) === null && !!voulu.get(2) && !!voulu.get(3) && voulu.get(4) === null);
cas("client conclu ou suspendu : aucune relance", ["conclue", "suspendue"].every((statut) => [...relancesVoulues({ statut, envois: [{ id: 1, slug: "a", envoye: "2026-12-21", retour: "" }] }).values()].every((v) => v === null)));

console.log("Un envoi saisi à la main, à un nouveau nom");
await laBase(env, async () => []);
const nbAvant = compte("SELECT COUNT(*) AS n FROM recherches");
cas("un slug qui n'est pas une chaîne : 400, aucune recherche créée", (await appel("POST", "/clients/envois", { client: { nom: "Orphelin" }, slug: 12 })).status === 400
  && compte("SELECT COUNT(*) AS n FROM recherches") === nbAvant);
cas("un bien inconnu de la gestion : 400, aucune recherche créée", (await appel("POST", "/clients/envois", { client: { nom: "Orphelin" }, slug: "villa-inventee" })).status === 400
  && compte("SELECT COUNT(*) AS n FROM recherches") === nbAvant);
const nouveau = await appel("POST", "/clients/envois", { client: { prenom: "Anna", nom: "Essai" }, reference: "GE-12" });
const r1 = nouveau.corps?.recherche, e1 = nouveau.corps?.envoi;
cas("201 : une recherche à son nom, origine « envois », l'envoi du jour noté à la main",
  nouveau.status === 201 && r1?.client?.nom === "Essai" && r1?.client?.prenom === "Anna" && r1?.origine === "envois"
  && r1?.envois?.length === 1 && r1.envois[0].reference === "GE-12" && r1.envois[0].envoye === jour() && r1.envois[0].origine === "gestion" && r1.envois[0].rappel === null);
const n1 = noteDe(e1);
cas("sa relance : une note d'auteur « envois », au compte de Greg, à 9 h quatre jours plus tard",
  !!n1 && n1.auteur === "envois" && n1.courtier === GREG && n1.rappel_le === neufHeures(jourPlus(jour(), 4)) && n1.rappel_etat === "programme" && n1.cle === `${GREG}:envoi:${e1}`);
cas("Alix la lit avec le prénom et le nom, jamais l'identifiant", (await lue(n1.id))?.texte_lu === "Relancer Anna Essai pour GE-12");
cas("…signalée une fois au socle", JSON.stringify(notesSignalees()) === JSON.stringify([n1.id]));
cas("sans critère, elle ne répond à aucun bien (fiche, Match)", r1.biens?.length === 0
  && !((await appel("GET", "/clients/correspondances")).corps?.correspondances || []).some((c) => c.recherche === r1.id));
cas("elle n'est pas annoncée à Alix comme une recherche", !signaux.some((s) => s.url.endsWith("/recherche")));
const seulementVente = await appel("PUT", `/clients/recherches/${r1.id}`, { criteres: { transaction: "vente" } });
cas("« vente » posée d'office ne suffit pas : toujours aucun bien", seulementVente.status === 200 && seulementVente.corps.recherche.biens.length === 0
  && !((await appel("GET", "/clients/correspondances")).corps?.correspondances || []).some((c) => c.recherche === r1.id));
cas("un nouveau client au nom d'un client existant se crée à part", (await appel("POST", "/clients/envois", { client: { prenom: "Anna", nom: "Essai" }, reference: "GE-13" })).corps?.recherche?.id !== r1.id);
notesSignalees();

console.log("Un envoi à un client connu, d'un bien de la gestion");
const connu = await appel("POST", "/clients/envois", { recherche: r1.id, slug: bien.slug, reference: bien.reference || "", rappel: jour(2) });
const e2 = connu.corps?.envoi, n2 = noteDe(e2);
cas("201 : le même client, deux envois", connu.status === 201 && connu.corps.recherche.id === r1.id && connu.corps.recherche.envois.length === 2);
cas("le rappel choisi remplace les quatre jours", n2?.rappel_le === neufHeures(jour(2)));
cas("Alix lit le titre du bien, en clair", (await lue(n2.id))?.texte_lu === `Relancer Anna Essai pour ${bien.titre}` && !n2.texte.includes(bien.slug));
notesSignalees();
cas("un rappel aujourd'hui ou avant est refusé", (await appel("POST", "/clients/envois", { recherche: r1.id, reference: "X", rappel: jour() })).status === 400);
cas("un envoi dans le futur est refusé, sur les deux routes", (await appel("POST", "/clients/envois", { recherche: r1.id, reference: "X", date: jour(1) })).status === 400
  && (await appel("POST", `/clients/recherches/${r1.id}/envois`, { reference: "X", date: jour(1) })).status === 400);
cas("sans bien, refusé", (await appel("POST", "/clients/envois", { recherche: r1.id })).status === 400);
cas("sans nom, refusé", (await appel("POST", "/clients/envois", { client: { prenom: "Seul" }, reference: "X" })).status === 400);
const longue = await appel("POST", "/clients/envois", { recherche: r1.id, reference: "R".repeat(300), date: jour(-10) });
cas("une référence tapée : 160 signes au plus", longue.corps?.recherche?.envois?.find((e) => e.id === longue.corps.envoi)?.reference?.length === 160);
const ancien = await appel("POST", "/clients/envois", { recherche: r1.id, reference: "GE-OLD", date: jour(-10) });
cas("un envoi d'il y a dix jours : aucune relance posée, son heure est passée", ancien.status === 201 && !noteDe(ancien.corps.envoi) && !notesSignalees().length);
const marque = await appel("POST", "/clients/envois", { recherche: r1.id, reference: "@[bien:villa-x] <i>`z`</i>" });
cas("les marqueurs d'une référence tapée ne passent pas dans le texte lu", (await lue(noteDe(marque.corps.envoi).id))?.texte_lu === "Relancer Anna Essai pour bien:villa-x i z /i");
await appel("DELETE", `/clients/recherches/${r1.id}/envois/${marque.corps.envoi}`);
notesSignalees();

console.log("Une seule relance par bien et par client");
const re1 = await appel("POST", `/clients/recherches/${r1.id}/envois`, { slug: autre.slug, date: jour(-1) });
const re2 = await appel("POST", `/clients/recherches/${r1.id}/envois`, { slug: autre.slug });
cas("le bien renvoyé : la relance passe au dernier envoi, l'ancienne à la corbeille", !!noteDe(re1.corps.envoi)?.supprimee_le && !noteDe(re2.corps.envoi)?.supprimee_le
  && compte("SELECT COUNT(*) AS n FROM notes n JOIN envois e ON e.note = n.id WHERE e.recherche = ? AND e.slug = ? AND n.supprimee_le IS NULL", r1.id, autre.slug) === 1);
await appel("DELETE", `/clients/recherches/${r1.id}/envois/${re2.corps.envoi}`);
cas("le dernier retiré : l'envoi d'avant reprend la sienne", !noteDe(re1.corps.envoi)?.supprimee_le && noteDe(re1.corps.envoi)?.rappel_le === neufHeures(jour(3)));
await appel("DELETE", `/clients/recherches/${r1.id}/envois/${re1.corps.envoi}`);
notesSignalees();

console.log("Le retour du client, le rappel déplacé");
const rep = await appel("PUT", `/clients/recherches/${r1.id}/envois/${e1}`, { retour: "Intéressé, visite samedi", repondu: true });
cas("« Répondu » : le retour est noté, la relance part à la corbeille et c'est signalé", rep.status === 200
  && rep.corps.recherche.envois.find((e) => e.id === e1)?.retour === "Intéressé, visite samedi" && !!rep.corps.recherche.envois.find((e) => e.id === e1)?.repondu
  && !!etatNote(n1.id).supprimee_le && JSON.stringify(notesSignalees()) === JSON.stringify([n1.id]));
cas("GET /notes ne la montre plus comme une tâche en cours", !((await appel("GET", "/notes")).corps?.notes || []).some((n) => n.id === n1.id));
await appel("PUT", `/clients/recherches/${r1.id}/envois/${e1}`, { retour: "Intéressé, visite samedi, confirmé" });
cas("un retour changé ne signale rien de plus", !notesSignalees().length && !!etatNote(n1.id).supprimee_le);
await appel("PUT", `/clients/recherches/${r1.id}/envois/${e1}`, { retour: "", repondu: false });
cas("« Sans réponse » remet la relance des quatre jours, la même note", noteDe(e1).id === n1.id && !etatNote(n1.id).supprimee_le && etatNote(n1.id).rappel_le === neufHeures(jourPlus(jour(), 4))
  && JSON.stringify(notesSignalees()) === JSON.stringify([n1.id]));
const sansTexte = await appel("PUT", `/clients/recherches/${r1.id}/envois/${e1}`, { retour: "", repondu: true });
const eSans = sansTexte.corps.recherche.envois.find((e) => e.id === e1);
cas("« Répondu » sans texte : répondu, aucun texte rangé, la relance part", eSans.retour === "" && eSans.repondu === jour() && !!etatNote(n1.id).supprimee_le);
await appel("PUT", `/clients/recherches/${r1.id}/envois/${e1}`, { repondu: false });
notesSignalees();
const deplace = await appel("PUT", `/clients/recherches/${r1.id}/envois/${e1}`, { rappel: jour(9) });
cas("un rappel déplacé à la main", deplace.status === 200 && deplace.corps.recherche.envois.find((e) => e.id === e1)?.rappel === jour(9)
  && noteDe(e1).rappel_le === neufHeures(jour(9)) && JSON.stringify(notesSignalees()) === JSON.stringify([n1.id]));
await appel("PUT", `/clients/recherches/${r1.id}/envois/${e1}`, { rappel: null });
cas("…puis rendu aux quatre jours", noteDe(e1).rappel_le === neufHeures(jourPlus(jour(), 4)));
notesSignalees();
cas("un rappel déplacé à aujourd'hui est refusé", (await appel("PUT", `/clients/recherches/${r1.id}/envois/${e1}`, { rappel: jour() })).status === 400);
cas("un envoi d'un autre client : 404", (await appel("PUT", `/clients/recherches/r0000000000/envois/${e1}`, { retour: "x" })).status === 404);
cas("une note par envoi, jamais deux", compte("SELECT COUNT(*) AS n FROM notes WHERE cle = ?", `${GREG}:envoi:${e1}`) === 1);

console.log("Client conclu ou suspendu");
await appel("PUT", `/clients/recherches/${r1.id}`, { suivi: { statut: "conclue" } });
cas("conclu : ses relances à la corbeille", !!etatNote(n1.id).supprimee_le && !!etatNote(n2.id).supprimee_le && notesSignalees().length === 2);
await appel("PUT", `/clients/recherches/${r1.id}`, { suivi: { statut: "active" } });
cas("de nouveau actif : elles reviennent, leur heure à venir", !etatNote(n1.id).supprimee_le && etatNote(n1.id).rappel_le === neufHeures(jourPlus(jour(), 4)) && !etatNote(n2.id).supprimee_le);
notesSignalees();

console.log("Les courses");
{
  // 1. Le lien perdu entre la note et l'envoi : retrouvé par la clé, réparé, jamais de seconde note.
  D1.sqlite.prepare("UPDATE envois SET note = NULL WHERE id = ?").run(e1);
  await appel("PUT", `/clients/recherches/${r1.id}/envois/${e1}`, { rappel: jour(6) });
  cas("lien perdu : la note retrouvée par sa clé, le lien réparé, aucune seconde note", noteDe(e1)?.id === n1.id && etatNote(n1.id).rappel_le === neufHeures(jour(6))
    && compte("SELECT COUNT(*) AS n FROM notes WHERE cle = ?", `${GREG}:envoi:${e1}`) === 1);
  D1.sqlite.prepare("UPDATE envois SET note = NULL WHERE id = ?").run(e1);
  await appel("DELETE", `/clients/recherches/${r1.id}/envois/${e1}`);
  cas("lien perdu puis envoi retiré : la note part quand même à la corbeille", !!etatNote(n1.id).supprimee_le);
  notesSignalees();
  // 2. Le retour noté pendant qu'une autre requête pose la note : la relecture la retire.
  const base = await laBase(env, async () => []);
  const c3 = await appel("POST", `/clients/recherches/${r1.id}/envois`, { reference: "COURSE" }, { modules: SANS });
  const croise = { prepare: (sql) => { const q = base.prepare(sql); if (!/^UPDATE envois SET note/.test(sql)) return q;
    return { bind: (...v) => ({ run: async () => { const r = await q.bind(...v).run(); D1.sqlite.prepare("UPDATE envois SET repondu = ? WHERE id = ?").run(jour(), c3.corps.envoi); return r; } }) }; }, batch: (l) => base.batch(l) };
  await synchroniser(env, config(), croise, r1.id, { attendre: (p) => apres.push(p) });
  while (apres.length) await Promise.all(apres.splice(0));
  cas("retour noté pendant la pose : la note relue part à la corbeille", !!noteDe(c3.corps.envoi)?.supprimee_le);
  const c4 = await appel("POST", `/clients/recherches/${r1.id}/envois`, { reference: "COURSE-2" }, { modules: SANS });
  const disparait = { prepare: (sql) => { const q = base.prepare(sql); if (!/^UPDATE envois SET note/.test(sql)) return q;
    return { bind: (...v) => ({ run: async () => { const r = await q.bind(...v).run(); D1.sqlite.prepare("DELETE FROM envois WHERE id = ?").run(c4.corps.envoi); return r; } }) }; }, batch: (l) => base.batch(l) };
  await synchroniser(env, config(), disparait, r1.id, { attendre: (p) => apres.push(p) });
  cas("envoi retiré pendant la pose : sa note ne reste pas", !!D1.sqlite.prepare("SELECT supprimee_le FROM notes WHERE cle = ?").get(`${GREG}:envoi:${c4.corps.envoi}`)?.supprimee_le);
  while (apres.length) await Promise.all(apres.splice(0));
  notesSignalees();
}

console.log("Alix et les envois");
const parAlix = await appel("POST", `/clients/recherches/${r1.id}/envois`, { slug: autre.slug }, { alix: true });
const nAlix = noteDe(parAlix.corps.envoi);
cas("un envoi noté par Alix porte son origine et sa relance", parAlix.status === 201 && parAlix.corps.recherche.envois.find((e) => e.id === parAlix.corps.envoi)?.origine === "alix" && !!nAlix);
notesSignalees();
cas("la saisie à la main est réservée à la gestion", (await appel("POST", "/clients/envois", { recherche: r1.id, reference: "X" }, { alix: true })).status === 403);
const alixNote = async (methode, suite, corps) => (await appel(methode, `/notes/${nAlix.id}${suite}`, corps, { alix: true })).status;
cas("Alix ne complète ni ne réécrit une relance, ni n'en change le jour", await alixNote("POST", "/ajouts", { texte: "x", cle: "wamid.ENV#1" }) === 403
  && await alixNote("PUT", "", { texte: "x", version: 1 }) === 403 && await alixNote("PUT", "/rappel", { quand: neufHeures(jour(8)) }) === 403
  && await alixNote("POST", "/corbeille") === 403);
cas("…la gestion non plus, par les routes des notes", (await appel("PUT", `/notes/${nAlix.id}/rappel`, { quand: neufHeures(jour(8)) })).status === 403);
cas("Alix garde la réservation de l'envoi du rappel", await alixNote("PUT", "/rappel", { reserver: true, si: nAlix.rappel_le }) === 200);
const match = await appel("POST", `/clients/recherches/${r1.id}/envois`, { slug: bien.slug, origine: "match" });
cas("un envoi validé dans Match le dit", match.corps.recherche.envois.find((e) => e.id === match.corps.envoi)?.origine === "match");
notesSignalees();

console.log("Un second courtier");
const deLea = await appel("POST", "/clients/envois", { client: { prenom: "Paul", nom: "Léa" }, reference: "LF-1" }, { lea: true });
const nLea = noteDe(deLea.corps.envoi);
cas("ses relances sont à son compte, avec sa clé", deLea.status === 201 && nLea?.courtier === "lea-frossard" && nLea.cle === `lea-frossard:envoi:${deLea.corps.envoi}`);
cas("elle ne touche pas aux envois de Greg", (await appel("PUT", `/clients/recherches/${r1.id}/envois/${e2}`, { repondu: true }, { lea: true })).status === 404
  && (await appel("POST", "/clients/envois", { recherche: r1.id, reference: "X" }, { lea: true })).status === 404);
notesSignalees();

console.log("Les plafonds");
{
  const r9 = (await appel("POST", "/clients/envois", { client: { nom: "Plafond" }, reference: "P-0", date: jour(-30) })).corps.recherche.id;
  const ins = D1.sqlite.prepare("INSERT INTO envois (recherche, reference, slug, envoye, retour) VALUES (?, 'P', '', ?, '')");
  for (let i = 1; i < 200; i++) ins.run(r9, jour(-30));
  const trop = await appel("POST", "/clients/envois", { recherche: r9, reference: "P-201" });
  cas("200 envois par client : le suivant refusé, avec un message clair", trop.status === 400 && /200 envois au plus/.test(trop.corps.erreur)
    && (await appel("POST", `/clients/recherches/${r9}/envois`, { reference: "P-201" })).status === 400);
  await appel("DELETE", `/clients/recherches/${r9}`);
}

console.log("Un envoi retiré, un client supprimé");
const nMatch = noteDe(match.corps.envoi);
notesSignalees();
const retire = await appel("DELETE", `/clients/recherches/${r1.id}/envois/${match.corps.envoi}`);
cas("un envoi retiré : sa relance à la corbeille, signalée ; l'envoi d'avant du même bien reprend la sienne", retire.status === 200
  && !!etatNote(nMatch.id).supprimee_le && !etatNote(n2.id).supprimee_le && JSON.stringify(notesSignalees().sort()) === JSON.stringify([nMatch.id, n2.id].sort()));
const actives = D1.sqlite.prepare("SELECT n.id FROM notes n JOIN envois e ON e.note = n.id WHERE e.recherche = ? AND n.supprimee_le IS NULL").all(r1.id).map((x) => x.id);
const supprime = await appel("DELETE", `/clients/recherches/${r1.id}`);
cas("un client supprimé : les relances de ses envois à la corbeille, un seul signal", supprime.status === 200 && actives.length >= 2
  && actives.every((id) => !!etatNote(id).supprimee_le) && notesSignalees().length === 1);

console.log("Le module envois éteint, puis rallumé");
{
  const r5 = (await appel("POST", "/clients/envois", { client: { nom: "Bascule" }, reference: "B-1" })).corps;
  const n5 = noteDe(r5.envoi);
  notesSignalees();
  const sansRappel = await appel("PUT", `/clients/recherches/${r5.recherche.id}/envois/${r5.envoi}`, { rappel: jour(12) }, { modules: SANS });
  cas("éteint : un rappel reçu est ignoré", sansRappel.status === 400 && etatNote(n5.id).rappel_le === neufHeures(jourPlus(jour(), 4)));
  const e6 = (await appel("POST", `/clients/recherches/${r5.recherche.id}/envois`, { reference: "B-2", rappel: jour(5) }, { modules: SANS })).corps;
  cas("éteint : un envoi ne pose aucune relance ni rappel", !noteDe(e6.envoi) && e6.recherche.envois.find((e) => e.id === e6.envoi).rappel === null && !notesSignalees().length);
  await appel("PUT", `/clients/recherches/${r5.recherche.id}/envois/${r5.envoi}`, { repondu: true }, { modules: SANS });
  cas("éteint : un retour noté retire quand même la relance existante", !!etatNote(n5.id).supprimee_le && JSON.stringify(notesSignalees()) === JSON.stringify([n5.id]));
  const e7 = (await appel("POST", `/clients/recherches/${r5.recherche.id}/envois`, { reference: "B-3", date: jour(-8) }, { modules: SANS })).corps;
  await appel("GET", "/clients");
  cas("rallumé : la lecture des clients rattrape la relance perdue, pas celle d'une heure passée", noteDe(e6.envoi)?.rappel_le === neufHeures(jourPlus(jour(), 4))
    && !noteDe(e7.envoi) && notesSignalees().includes(noteDe(e6.envoi).id));
  await appel("GET", "/clients");
  cas("…une fois : la relire ne crée rien de plus", compte("SELECT COUNT(*) AS n FROM notes WHERE cle = ?", `${GREG}:envoi:${e6.envoi}`) === 1 && !notesSignalees().length);
  const sans = await appel("POST", "/clients/envois", { client: { nom: "Sans Module" }, reference: "X" }, { modules: SANS });
  cas("éteint : la saisie à la main n'existe pas (404)", sans.status === 404);
  await appel("DELETE", `/clients/recherches/${r5.recherche.id}`, null, { modules: SANS });
  notesSignalees();
}
console.log("La migration des colonnes, sans coupure");
{
  const vieille = await fauxD1();
  const e = { ...env, RECHERCHES: vieille };
  oublierBase();
  await baseRecherches(e, async () => []);
  for (const c of ["origine", "rappel", "note", "repondu"]) vieille.sqlite.exec(`ALTER TABLE envois DROP COLUMN ${c}`);
  vieille.sqlite.exec("ALTER TABLE recherches DROP COLUMN origine");
  vieille.sqlite.prepare("INSERT INTO recherches (id, courtier, cree, modifie, nom) VALUES ('r00000000aa', ?, '2026-11-01', '2026-11-01', 'Ancien')").run(GREG);
  vieille.sqlite.prepare("INSERT INTO envois (recherche, reference, envoye, retour) VALUES ('r00000000aa', 'GE-9', '2026-11-02', '')").run();
  oublierBase();
  await baseRecherches(e, async () => []);
  const colsE = vieille.sqlite.prepare("PRAGMA table_info(envois)").all().map((c) => c.name);
  const colsR = vieille.sqlite.prepare("PRAGMA table_info(recherches)").all().map((c) => c.name);
  const ligne = vieille.sqlite.prepare("SELECT * FROM envois WHERE recherche = 'r00000000aa'").get();
  cas("une base d'avant reçoit ses colonnes, ses envois gardés, sans origine ni rappel", ["origine", "rappel", "note", "repondu"].every((c) => colsE.includes(c)) && colsR.includes("origine")
    && ligne.reference === "GE-9" && ligne.origine === null && ligne.rappel === null && ligne.note === null && ligne.repondu === null);
  await baseRecherches(e, async () => []);
  oublierBase();
  await baseRecherches(e, async () => []);
  cas("la relancer ne change rien", vieille.sqlite.prepare("PRAGMA table_info(envois)").all().length === colsE.length);
  oublierBase();
}

globalThis.fetch = vrai;
console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
for (const e of echecs) console.log(`  - ${e}`);
process.exit(echecs.length ? 1 : 0);
