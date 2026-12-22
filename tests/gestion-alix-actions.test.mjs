// Alix en panneau, lot 2, tâches 2 et 3 : la table alix_actions (gestion/alix-actions.mjs), son écriture par les routes
// d'annonce, et les routes du panneau (gestion/alix.mjs) : la conversation complétée, le Suivi d'un bien, « Annuler ».
// La garde « le compte de Greg ne voit rien » est dans tests/gestion-alix-panneau.test.mjs.
//
// Les comptes sont des comptes d'essai (gregory-lyonnet, julien-essai), aux adresses en .test ; le bien est le bien
// d'essai off-market des tests ; le client, une recherche fabriquée ici.
//
// Usage : node tests/gestion-alix-actions.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const { CLE_COMPTES } = await import(pathToFileURL(path.join(SITE, "gestion", "alix-panneau.mjs")));
const { gestion, signer, fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { alixRoute } = await import(pathToFileURL(path.join(SITE, "gestion", "alix.mjs")));
const { cartesDesMessages } = await import(pathToFileURL(path.join(SITE, "gestion", "alix-cartes.mjs")));
const { ouvrirTour, TOUR_S } = await import(pathToFileURL(path.join(SITE, "gestion", "alix-actions.mjs")));
const { base: baseRecherches, creer } = await import(pathToFileURL(path.join(SITE, "gestion", "recherches-d1.mjs")));
const { lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));
const { BIEN_ESSAI, fauxD1, fauxGithub, fauxR2 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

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
const CLE_SITE = "c".repeat(40);
const GREG = "gregory-lyonnet";
const JULIEN = "julien-essai";
const BIEN = BIEN_ESSAI.slug;
const hash = await fabriquerHash("mot-de-passe-de-test");
const COMPTES = [
  { courtier: GREG, email: "greg@essai.test", role: "admin", hash },
  { courtier: JULIEN, email: "julien@essai.test", role: "admin", hash },
];
const R2 = fauxR2();
const db = await fauxD1();
const MODULES_ALLUMES = lireClient("fourseasons").modules;
const MODULES_ETEINTS = MODULES_ALLUMES.filter((m) => m !== "alix-panneau");
const PORTE = "https://porte.essai.workers.dev";
const envDe = (modules) => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: SECRET, GESTION_GITHUB_TOKEN: "jeton", PHOTOS: R2, RECHERCHES: db,
  GESTION_ALIX_CLE: CLE_ALIX, GESTION_ALIX_COMPTES: "greg@essai.test,julien@essai.test",
  SOCLE_URL: PORTE, SOCLE_SITE_CLE: CLE_SITE, SOCLE_CLIENT: "agence-essai", GESTION_PANNEAU_CLE: "p".repeat(40),
  ASSETS: { fetch: async () => new Response("absent", { status: 404 }) },
});
const liste = (comptes) => R2.put(CLE_COMPTES, JSON.stringify({ comptes }));
await liste([JULIEN]);
const cookie = async (courtier) => `mp_gestion=${await signer({ c: courtier, exp: Math.floor(Date.now() / 1000) + 600 }, SECRET)}`;

// La fausse porte : pendant un test, `porte.repondre(url, options)` répond à tout appel vers PORTE ; le reste va au faux
// GitHub (fauxGithub remplace globalThis.fetch à chaque dépôt neuf).
const porte = { repondre: null, appels: [] };
let depot;
function depotNeuf() {
  depot = fauxGithub(RACINE);
  const github = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).startsWith(PORTE)) {
      porte.appels.push({ url: String(url), options, corps: options.body ? JSON.parse(options.body) : null });
      return porte.repondre(String(url), options);
    }
    return github(url, options);
  };
  try { db.sqlite.exec("DELETE FROM alix_actions"); } catch {}
}

const alix = (email, tour) => ({ Authorization: `Bearer ${CLE_ALIX}`, "X-Gestion-Compte": email, "Content-Type": "application/json", ...(tour !== undefined ? { "x-alix-tour": tour } : {}) });
const parCookie = async (courtier, plus = {}) => ({ Cookie: await cookie(courtier), Origin: "https://gestion.essai.test", "Content-Type": "application/json", ...plus });

/** Une requête à la gestion : {status, corps, json, entetes}. */
async function appel(methode, chemin, { entetes, corps, modules = MODULES_ALLUMES } = {}) {
  const r = await gestion(new Request("https://gestion.essai.test" + chemin, {
    method: methode, headers: entetes ?? await parCookie(JULIEN), body: corps === undefined ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps),
  }), envDe(modules), { modules });
  const texte = await r.text();
  let lu = null;
  try { lu = JSON.parse(texte); } catch {}
  return { status: r.status, corps: texte, json: lu, entetes: r.headers };
}
const shaDe = async (entetes) => (await appel("GET", "/api/gestion/resume", { entetes: entetes ?? await parCookie(JULIEN) })).json.sha;
async function prix(entetes, montant, { modules, slug = BIEN, sha } = {}) {
  return appel("PUT", `/api/gestion/annonces/${slug}`, { entetes, modules, corps: { sha: sha ?? await shaDe(entetes), champs: { prix: { montant, devise: "CHF" } } } });
}
const visibilite = (entetes, corps, modules) => appel("PUT", `/api/gestion/annonces/${BIEN}/visibilite`, { entetes, modules, corps });
const annuler = async (id, courtier = JULIEN) => appel("POST", `/api/gestion/alix/actions/${id}/annuler`, { entetes: await parCookie(courtier), corps: "{}" });
const suivi = async (courtier = JULIEN, bien = BIEN) => appel("GET", `/api/gestion/alix/actions?bien=${bien}`, { entetes: await parCookie(courtier) });

/** Les lignes d'alix_actions, dans l'ordre d'écriture ; aucune si la table n'existe pas. */
function lignes() {
  try {
    return db.sqlite.prepare("SELECT * FROM alix_actions ORDER BY rowid").all().map((l) => ({ ...l, avant: JSON.parse(l.avant), apres: JSON.parse(l.apres) }));
  } catch {
    return [];
  }
}
const leBien = () => {
  const d = depot.donnees();
  const affichee = d.annonces.find((a) => a.slug === BIEN);
  const annonce = affichee || (d.masquees || []).find((a) => a.slug === BIEN);
  return { annonce, masquee: !affichee, archivee: !!annonce?.archivee };
};
const TOUR = "0123456789abcdef0123456789abcdef";
const tour = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (o) => o.toString(16).padStart(2, "0")).join("");
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const PRIX_DEPART = { prix: "CHF 20’000’000.-", en: "CHF 20,000,000" };
// Un tour n'écrit que s'il a été ouvert par la gestion pour ce compte (le POST de la conversation le fait) : ici, à la main.
const ouvrir = (t, compte = JULIEN) => ouvrirTour({ RECHERCHES: db }, compte, t);
await ouvrir(TOUR);

/** Ce que console.error reçoit pendant `faire`, en lignes de texte. */
async function erreursDe(faire) {
  const vues = [];
  const avant = console.error;
  console.error = (...x) => vues.push(x.map(String).join(" "));
  try { await faire(); } finally { console.error = avant; }
  return vues;
}

/** D1 en panne sur les requêtes dont le texte passe `motif`, le temps de `faire`. */
async function enPanne(motif, faire) {
  const prepare = db.prepare;
  db.prepare = (sql) => {
    if (!motif.test(sql)) return prepare(sql);
    const panne = async () => { throw new Error("D1 en panne (essai)"); };
    const q = { bind: () => q, run: panne, all: panne, first: panne };
    return q;
  };
  try { return await faire(); } finally { db.prepare = prepare; }
}

// ── WhatsApp : rien de neuf ─────────────────────────────────────

console.log("WhatsApp : rien de neuf");
{
  const parcours = async (modules) => {
    depotNeuf();
    const e = alix("julien@essai.test");
    const sortie = [];
    for (const r of [await prix(e, 18000000, { modules }), await visibilite(e, { masquee: true }, modules)]) sortie.push([r.status, r.corps]);
    return sortie;
  };
  const eteint = await parcours(MODULES_ETEINTS);
  const allume = await parcours(MODULES_ALLUMES);
  cas("whatsapp_rien_de_neuf : compte de la liste, sans en-tête de tour : réponses identiques au module éteint, octet pour octet",
    eteint.every(([s]) => s === 200) && egal(eteint, allume), JSON.stringify(allume.map(([s]) => s)));
  cas("…aucune ligne écrite", lignes().length === 0);
}

// ── Le tour, compte hors liste ──────────────────────────────────

console.log("\nLe tour, compte hors liste");
{
  depotNeuf();
  const tourGreg = tour();
  await ouvrir(tourGreg, GREG);
  const e = alix("greg@essai.test", tourGreg);
  const a = await prix(e, 18000000);
  const b = await visibilite(e, { masquee: true });
  cas("tour_compte_hors_liste : le compte de Greg, en-tête valable : enregistré, aucune ligne", a.status === 200 && b.status === 200 && lignes().length === 0);
}

// ── Le tour lié au compte ───────────────────────────────────────

console.log("\nLe tour lié au compte");
{
  depotNeuf();
  const invente = tour();
  const traces = await erreursDe(async () => {
    const r = await prix(alix("julien@essai.test", invente), 18000000);
    cas("tour_invente : un tour que la gestion n'a pas ouvert : enregistré, aucune ligne", r.status === 200 && lignes().length === 0, `${r.status} ${lignes().length}`);
  });
  cas("…noté en console.error, sans le tour ni le compte", traces.length === 1 && /tour inconnu/.test(traces[0]) && !traces[0].includes(invente) && !/julien/.test(traces[0]),
    JSON.stringify(traces));

  depotNeuf();
  const deGreg = tour();
  await ouvrir(deGreg, GREG);
  let r2;
  await erreursDe(async () => { r2 = await prix(alix("julien@essai.test", deGreg), 18000000); });
  cas("tour_autre_compte : le tour ouvert pour un compte hors de la liste : aucune ligne", r2.status === 200 && lignes().length === 0, `${r2.status} ${lignes().length}`);

  // En production, Alix agit avec l'adresse de Greg, quel que soit le compte du panneau (essai du 18.12.2026) : la
  // ligne est au nom du compte qui a ouvert le tour.
  depotNeuf();
  const duPanneau = tour();
  await ouvrir(duPanneau, JULIEN);
  const rG = await prix(alix("greg@essai.test", duPanneau), 18000000);
  const lG = lignes();
  cas("alix_sous_greg : tour ouvert par le panneau de Julien, Alix agit en Greg : une ligne, au nom de Julien",
    rG.status === 200 && lG.length === 1 && lG[0].compte === JULIEN && lG[0].tour === duPanneau, `${rG.status} ${JSON.stringify(lG)}`);

  depotNeuf();
  const echu = tour();
  db.sqlite.prepare("INSERT INTO alix_tours (tour, compte, exp) VALUES (?, ?, ?)").run(echu, JULIEN, Math.floor(Date.now() / 1000) - 1);
  let r3;
  await erreursDe(async () => { r3 = await prix(alix("julien@essai.test", echu), 18000000); });
  cas("tour_echu : un tour ouvert pour ce compte mais échu : aucune ligne", r3.status === 200 && lignes().length === 0, `${r3.status} ${lignes().length}`);

  depotNeuf();
  const normal = tour();
  await ouvrir(normal);
  const r4 = await prix(alix("julien@essai.test", normal), 18000000);
  cas("tour_normal : le tour ouvert pour ce compte : sa ligne", r4.status === 200 && lignes().length === 1 && lignes()[0].tour === normal, `${r4.status} ${lignes().length}`);
  const ligne = db.sqlite.prepare("SELECT compte, exp FROM alix_tours WHERE tour = ?").get(normal);
  const maintenant = Math.floor(Date.now() / 1000);
  cas("…le tour rangé avec son compte, échéance à maintenant + 300 s", ligne?.compte === JULIEN && ligne.exp >= maintenant + TOUR_S - 2 && ligne.exp <= maintenant + TOUR_S);
  cas("…les tours échus purgés à l'ouverture suivante", !db.sqlite.prepare("SELECT 1 FROM alix_tours WHERE tour = ?").get(echu));
}

// ── Le tour écrit ───────────────────────────────────────────────

console.log("\nLe tour écrit");
{
  depotNeuf();
  const e = alix("julien@essai.test", TOUR);
  const r = await prix(e, 18000000);
  const l = lignes();
  cas("tour_ecrit : une baisse de prix, une ligne « prix »", r.status === 200 && l.length === 1 && l[0].genre === "prix", `${r.status} ${l.length}`);
  cas("…avant et apres sous la forme rangée dans l'annonce", egal(l[0]?.avant, PRIX_DEPART) && egal(l[0]?.apres, { prix: "CHF 18’000’000.-", en: "CHF 18,000,000" }),
    JSON.stringify(l[0]));
  cas("…le tour, le compte, le bien ; ni message, ni annulation", l[0]?.tour === TOUR && l[0]?.compte === JULIEN && l[0]?.bien === BIEN
    && l[0]?.message === null && l[0]?.annulee === null && /^a[0-9a-f]{12}$/.test(l[0]?.id) && Math.abs(l[0]?.quand - Date.now()) < 60000);
  cas("…la réponse est celle d'avant : sha et annonce", Object.keys(r.json).sort().join() === "annonce,sha" && r.json.annonce.prix === "CHF 18’000’000.-");
  const meme = await prix(e, 18000000);
  cas("…le même prix redit : aucune ligne de plus", meme.status === 200 && lignes().length === 1);

  const etapes = [
    [{ masquee: true }, "masquer", { masquee: false, archivee: false }, { masquee: true, archivee: false }],
    [{ archivee: true }, "archiver", { masquee: true, archivee: false }, { masquee: true, archivee: true }],
    [{ archivee: false }, "remettre", { masquee: true, archivee: true }, { masquee: true, archivee: false }],
    [{ masquee: false }, "remettre", { masquee: true, archivee: false }, { masquee: false, archivee: false }],
    [{ archivee: true }, "archiver", { masquee: false, archivee: false }, { masquee: true, archivee: true }],
    [{ masquee: false }, "remettre", { masquee: true, archivee: true }, { masquee: false, archivee: false }],
  ];
  for (const [corps, genre, avant, apres] of etapes) {
    const n = lignes().length;
    const v = await visibilite(e, corps);
    const d = lignes().at(-1);
    cas(`…${JSON.stringify(corps)} : « ${genre} », ${JSON.stringify(avant)} → ${JSON.stringify(apres)}`,
      v.status === 200 && lignes().length === n + 1 && d.genre === genre && egal(d.avant, avant) && egal(d.apres, apres), JSON.stringify(d));
  }
}

// ── Ce qui n'écrit rien ─────────────────────────────────────────

console.log("\nCe qui n'écrit rien");
{
  depotNeuf();
  for (const [nom, valeur] of [["majuscules", TOUR.toUpperCase()], ["31 caractères", TOUR.slice(1)], ["33 caractères", TOUR + "0"], ["pas hexadécimal", "z".repeat(32)], ["vide", ""]]) {
    const e = alix("julien@essai.test", valeur);
    await prix(e, 17000000 + lignes().length);
    cas(`tour_hors_forme (${nom}) : ignoré, aucune ligne`, lignes().length === 0);
  }
  // Une espace autour se perd dans l'en-tête HTTP lui-même : un préfixe, lui, reste.
  await visibilite(alix("julien@essai.test", "t" + TOUR), { masquee: true });
  cas("tour_hors_forme : masquage avec un tour préfixé, aucune ligne", lignes().length === 0 && leBien().masquee);

  depotNeuf();
  const c = await parCookie(JULIEN, { "x-alix-tour": TOUR });
  const a = await prix(c, 16000000);
  const b = await visibilite(c, { masquee: true });
  cas("cookie_rien : le compte de la liste à la main, même avec un en-tête de tour : aucune ligne", a.status === 200 && b.status === 200 && lignes().length === 0);

  depotNeuf();
  const e = alix("julien@essai.test", TOUR);
  const t = await appel("PUT", `/api/gestion/annonces/${BIEN}`, { entetes: e, corps: { sha: await shaDe(e), champs: { titre: "Propriété d'essai, retouchée" } } });
  cas("texte_seul_rien : une retouche du titre dans un tour : enregistrée, aucune ligne", t.status === 200 && lignes().length === 0);

  depotNeuf();
  const vieux = await shaDe(e);
  await prix(await parCookie(JULIEN), 15000000);
  const perime = await prix(e, 14000000, { sha: vieux });
  const inconnu = await prix(e, 14000000, { slug: "bien-qui-n-existe-pas" });
  await visibilite(e, { masquee: true });
  const n = lignes().length;
  const deja = await visibilite(e, { masquee: true });
  cas("refus_rien : un PUT refusé (409 donnée changée, 404 inconnu, 400 déjà masquée) n'écrit rien",
    perime.status === 409 && inconnu.status === 404 && deja.status === 400 && n === 1 && lignes().length === 1, `${perime.status} ${inconnu.status} ${deja.status} ${n}`);
}

// ── Annuler ─────────────────────────────────────────────────────

console.log("\nAnnuler");
{
  // Chaque annulation réussie écrit sa trace au fil (lot 5) : la porte la prend.
  porte.repondre = async () => new Response(JSON.stringify({ id: "t0", quand: 1797580000.5 }));
  depotNeuf();
  const e = alix("julien@essai.test", TOUR);
  await prix(e, 18000000);
  const id = lignes()[0].id;
  const r = await annuler(id);
  cas("baisse_puis_annulation : 200, le prix revient, l'anglais aussi", r.status === 200 && leBien().annonce.prix === PRIX_DEPART.prix && leBien().annonce.en.prix === PRIX_DEPART.en,
    `${r.status} ${r.corps}`);
  const action = r.json?.action;
  cas("…{action} : annulée, plus annulable, mêmes champs que dans la conversation",
    action && Object.keys(action).sort().join() === "annulable,annulee,apres,apresTexte,avant,avantTexte,bien,genre,id,quand"
    && action.id === id && typeof action.annulee === "number" && action.annulable === false && action.avantTexte === "CHF 20’000’000" && action.apresTexte === "CHF 18’000’000",
    JSON.stringify(action));
  cas("…annulee posé dans la table, no-store", typeof lignes()[0].annulee === "number" && r.entetes.get("cache-control") === "no-store");
  const s = await suivi();
  cas("…le Suivi a deux lignes, la plus récente d'abord, aux bons textes",
    s.status === 200 && egal(s.json?.lignes?.map((l) => l.texte), ["Prix passé de CHF 18’000’000 à CHF 20’000’000.", "Prix passé de CHF 20’000’000 à CHF 18’000’000."])
    && s.json.lignes.every((l) => Object.keys(l).sort().join() === "id,quand,texte") && s.json.lignes[0].quand >= s.json.lignes[1].quand
    && s.entetes.get("cache-control") === "no-store", s.corps);
  const autre = await suivi(JULIEN, "un-autre-bien");
  cas("…le Suivi d'un autre bien : vide", autre.status === 200 && egal(autre.json, { lignes: [] }));

  depotNeuf();
  await prix(e, 18000000);
  await prix(e, 17000000);
  const [a1, a2] = lignes().map((l) => l.id);
  const vieille = await annuler(a1);
  cas("seconde_action_409 : la première de deux actions sur le bien ne s'annule pas",
    vieille.status === 409 && vieille.json?.erreur === "Seule la dernière action sur ce bien s'annule." && leBien().annonce.prix === "CHF 17’000’000.-");
  const une = await annuler(a2);
  const deux = await annuler(a2);
  cas("deux_fois_409 : la seconde annulation de la même action",
    une.status === 200 && deux.status === 409 && deux.json?.erreur === "Cette action est déjà annulée." && leBien().annonce.prix === "CHF 18’000’000.-");
  const encore = await annuler(a1);
  cas("…la plus récente annulée, la précédente ne s'annule toujours pas", encore.status === 409 && encore.json?.erreur === "Seule la dernière action sur ce bien s'annule.");

  depotNeuf();
  await prix(e, 18000000);
  const a3 = lignes()[0].id;
  await prix(await parCookie(JULIEN), 19000000);
  const commits = depot.commits.length;
  const main = await annuler(a3);
  cas("a_la_main_409 : le prix changé à la main entre-temps, rien n'est annulé",
    main.status === 409 && main.json?.erreur === "Le prix a changé depuis. Rien n'est annulé." && leBien().annonce.prix === "CHF 19’000’000.-"
    && depot.commits.length === commits && lignes()[0].annulee === null, main.corps);

  // L'anglais changé à la main après la baisse : rien n'est annulé non plus.
  depotNeuf();
  await prix(e, 18000000);
  const aEn = lignes()[0].id;
  const d = depot.donnees();
  const lui = [...d.annonces, ...(d.masquees || [])].find((x) => x.slug === BIEN);
  lui.en = { ...(lui.en || {}), prix: "CHF 18,500,000" };
  depot.poser("config/myproperties-objets.json", JSON.stringify(d, null, 2) + "\n");
  const commitsEn = depot.commits.length;
  const anglais = await annuler(aEn);
  cas("anglais_a_la_main_409 : le prix anglais changé à la main après la baisse, rien n'est annulé",
    anglais.status === 409 && anglais.json?.erreur === "Le prix a changé depuis. Rien n'est annulé." && depot.commits.length === commitsEn
    && leBien().annonce.prix === "CHF 18’000’000.-" && leBien().annonce.en.prix === "CHF 18,500,000" && lignes()[0].annulee === null, anglais.corps);

  // `annulee` se pose avant l'écriture : une panne de D1 à ce moment n'écrit rien dans le dépôt.
  depotNeuf();
  await prix(e, 18000000);
  const aPanne = lignes()[0].id;
  const commitsPanne = depot.commits.length;
  let panne;
  await erreursDe(() => enPanne(/SET annulee = \?/, async () => { panne = await annuler(aPanne); }));
  cas("panne_au_marquage : D1 en panne quand l'annulation se pose : une erreur, rien n'est écrit dans le dépôt",
    panne?.status === 502 && depot.commits.length === commitsPanne && leBien().annonce.prix === "CHF 18’000’000.-" && lignes()[0].annulee === null,
    `${panne?.status} ${depot.commits.length - commitsPanne}`);

  // L'écriture refusée (le prix changé à la main) : annulee revient à NULL, et l'annulation repasse après correction.
  depotNeuf();
  await prix(e, 18000000);
  const aRefus = lignes()[0].id;
  await prix(await parCookie(JULIEN), 19000000);
  const refus = await annuler(aRefus);
  await prix(await parCookie(JULIEN), 18000000);
  const apres = await annuler(aRefus);
  cas("refus_puis_correction : 409, annulee remis à NULL ; le prix remis à la main, l'annulation passe",
    refus.status === 409 && apres.status === 200 && leBien().annonce.prix === PRIX_DEPART.prix && typeof lignes()[0].annulee === "number", `${refus.status} ${apres.status} ${apres.corps}`);

  // Le retour en arrière lui-même en panne : noté.
  depotNeuf();
  await prix(e, 18000000);
  const aRetour = lignes()[0].id;
  await prix(await parCookie(JULIEN), 19000000);
  let retour;
  const tracesRetour = await erreursDe(() => enPanne(/SET annulee = NULL/, async () => { retour = await annuler(aRetour); }));
  cas("…le retour à NULL en panne : la réponse reste le refus de l'écriture, noté en console.error",
    retour?.status === 409 && tracesRetour.some((t) => /annulation non retirée/.test(t)), JSON.stringify(tracesRetour));

  // Deux annulations en même temps : une seule passe.
  depotNeuf();
  await prix(e, 18000000);
  const aDouble = lignes()[0].id;
  const commitsDouble = depot.commits.length;
  // Les deux requêtes ont lu l'action (non annulée) avant que l'une n'écrive : elles s'attendent à la lecture des
  // dernières actions du bien (dernieresSurLesBiens), la dernière lecture avant l'annulation.
  const batch = db.batch;
  let arrivees = 0, lacher;
  const ensemble = new Promise((f) => { lacher = f; setTimeout(f, 3000); });
  db.batch = async (liste) => {
    if (liste.some((q) => /SELECT id FROM alix_actions WHERE bien/.test(q.sql))) {
      if (++arrivees === 2) lacher();
      await ensemble;
    }
    return batch(liste);
  };
  let x, y;
  try {
    [x, y] = await Promise.all([annuler(aDouble), annuler(aDouble)]);
  } finally {
    db.batch = batch;
  }
  const perdante = x.status === 200 ? y : x;
  cas("deux_en_meme_temps : une seule passe, l'autre 409 « déjà annulée », un seul commit",
    arrivees === 2 && [x.status, y.status].sort().join() === "200,409" && perdante.json?.erreur === "Cette action est déjà annulée." && depot.commits.length === commitsDouble + 1
    && leBien().annonce.prix === PRIX_DEPART.prix, `${x.status} ${x.corps} / ${y.status} ${y.corps} / ${depot.commits.length - commitsDouble}`);

  depotNeuf();
  await visibilite(e, { masquee: true });
  const a4 = lignes()[0].id;
  await visibilite(await parCookie(JULIEN), { masquee: false });
  const vis = await annuler(a4);
  cas("…un bien remis en ligne à la main après un masquage d'Alix : « Le bien a changé depuis. Rien n'est annulé. »",
    vis.status === 409 && vis.json?.erreur === "Le bien a changé depuis. Rien n'est annulé." && !leBien().masquee && lignes()[0].annulee === null);

  depotNeuf();
  await visibilite(e, { archivee: true });
  const a5 = lignes()[0].id;
  const r5 = await annuler(a5);
  cas("archiver_puis_annuler : un bien en ligne archivé, l'annulation le remet en ligne", r5.status === 200 && !leBien().masquee && !leBien().archivee);

  depotNeuf();
  await visibilite(await parCookie(JULIEN), { masquee: true });
  await visibilite(e, { archivee: true });
  const a6 = lignes()[0].id;
  const r6 = await annuler(a6);
  cas("…un bien masqué archivé : l'annulation le sort des archives et le laisse masqué", r6.status === 200 && leBien().masquee && !leBien().archivee);

  depotNeuf();
  await visibilite(e, { archivee: true });
  await visibilite(e, { archivee: false });
  const [, a8] = lignes().map((l) => l.id);
  const r8 = await annuler(a8);
  cas("…sortir des archives puis annuler : de nouveau archivé", r8.status === 200 && leBien().masquee && leBien().archivee);

  depotNeuf();
  await liste([JULIEN, GREG]);
  await prix(e, 18000000);
  const a7 = lignes()[0].id;
  const greg = await annuler(a7, GREG);
  const gregSuivi = await suivi(GREG);
  const inconnue = await annuler("a000000000000");
  cas("autre_compte_404 : l'action d'un autre compte de la liste, ou inconnue : 404, rien n'est annulé",
    greg.status === 404 && inconnue.status === 404 && leBien().annonce.prix === "CHF 18’000’000.-" && lignes()[0].annulee === null);
  cas("…son Suivi ne montre pas l'action de l'autre compte", gregSuivi.status === 200 && egal(gregSuivi.json, { lignes: [] }));
  await liste([JULIEN]);
  const horsListe = await annuler(a7, GREG);
  cas("…le compte hors liste : 404 « Introuvable. »", horsListe.status === 404 && horsListe.json?.erreur === "Introuvable.");
}

// ── La trace de l'annulation (lot 5, décision 3) ────────────────

/** La signature v3 du compte pour une trace, recalculée ici comme le noyau la vérifie : le compte signé, ou null. */
async function traceSignee(options, texte) {
  const m = /^v3:([a-z0-9][a-z0-9._-]{0,79}):([1-9][0-9]{0,11}):([0-9a-f]{64})$/.exec(options.headers?.["x-gestion-compte"] ?? "");
  if (!m) return null;
  const { createHash, createHmac } = await import("node:crypto");
  const empreinte = createHash("sha256").update(texte, "utf8").digest("hex");
  const attendu = createHmac("sha256", "p".repeat(40)).update(`v3\n${m[1]}\n${m[2]}\nPOST\n/site/conversation/trace\n${empreinte}\n`, "utf8").digest("hex");
  return attendu === m[3] ? m[1] : null;
}
// Le bien d'essai est une maison individuelle de Cologny ; un autre bien a ce type dans cette commune : le titre suit.
const NOM = "la maison individuelle de Cologny « Propriété d'essai off-market »";
const NOM_M = "La maison individuelle de Cologny « Propriété d'essai off-market »";

console.log("\nLa trace de l'annulation");
{
  const e = alix("julien@essai.test", TOUR);
  depotNeuf();
  porte.appels = [];
  porte.repondre = async () => new Response(JSON.stringify({ id: "t42", quand: 1797580000.25 }));
  await prix(e, 18000000);
  const r = await annuler(lignes()[0].id);
  const traces = porte.appels.filter((a) => a.url === `${PORTE}/site/agence-essai/conversation/trace`);
  const phrase = `Le prix de ${NOM} est de nouveau CHF 20’000’000.`;
  cas("annulation_trace : le socle reçoit la phrase exacte, une fois, en POST {texte}", traces.length === 1 && traces[0].options.method === "POST"
    && egal(traces[0].corps, { texte: phrase }) && traces[0].options.headers.authorization === `Bearer ${CLE_SITE}` && traces[0].options.redirect === "manual",
    JSON.stringify(traces.map((t) => t.corps)));
  cas("…signée v3 pour le compte de la session, sur la route de la trace et ce texte", (await traceSignee(traces[0]?.options ?? {}, phrase)) === JULIEN);
  const m = r.json?.message;
  cas("…la réponse : {action, message} ; message : id et quand du socle, la phrase, la carte du bien",
    r.status === 200 && egal(Object.keys(r.json).sort(), ["action", "message"]) && egal(Object.keys(m).sort(), ["cartes", "id", "quand", "texte"])
    && m.id === "t42" && m.quand === 1797580000.25 && m.texte === phrase && m.cartes.length === 1 && m.cartes[0].ref === BIEN && m.cartes[0].prix === "CHF 20’000’000",
    r.corps);
  const rangees = await cartesDesMessages(envDe(MODULES_ALLUMES), JULIEN, ["t42"]);
  cas("…la carte du bien rangée sous l'id de la trace (l'historique la rend après un rechargement)",
    egal(rangees.get("t42")?.cartes, [{ genre: "bien", ref: BIEN }]), JSON.stringify([...rangees]));

  // Les états : masquée, archivée, en ligne (l'état d'avant l'action, revenu).
  const phrases = [];
  porte.repondre = async (url, options) => {
    phrases.push(JSON.parse(options.body).texte);
    return new Response(JSON.stringify({ id: `t${phrases.length}`, quand: 1797580001 }));
  };
  depotNeuf();
  await visibilite(e, { archivee: true });
  await annuler(lignes()[0].id);
  depotNeuf();
  await visibilite(await parCookie(JULIEN), { masquee: true });
  await visibilite(e, { archivee: true });
  await annuler(lignes()[0].id);
  depotNeuf();
  await visibilite(e, { archivee: true });
  await visibilite(e, { archivee: false });
  await annuler(lignes()[1].id);
  cas("annulation_trace_visibilite : en ligne, masquée, archivée", egal(phrases, [
    `${NOM_M} est de nouveau en ligne.`, `${NOM_M} est de nouveau masquée.`, `${NOM_M} est de nouveau archivée.`,
  ]), JSON.stringify(phrases));

  // Le socle dort (injoignable), refuse (403), ou rend un corps illisible : l'annulation reste faite, la phrase est rendue.
  for (const [nom, repondre] of [
    ["en panne", async () => { throw new Error("réseau (essai)"); }],
    ["refuse", async () => new Response(JSON.stringify({ erreur: "compte refusé" }), { status: 403 })],
    ["illisible", async () => new Response("pas du json")],
  ]) {
    depotNeuf();
    porte.repondre = repondre;
    await prix(e, 18000000);
    let rp;
    const erreurs = await erreursDe(async () => { rp = await annuler(lignes()[0].id); });
    cas(`annulation_socle_${nom.replace(" ", "_")} : 200, le prix revenu, message.id null, la phrase présente, noté en console.error`,
      rp.status === 200 && leBien().annonce.prix === PRIX_DEPART.prix && typeof lignes()[0].annulee === "number"
      && rp.json?.message?.id === null && rp.json.message.quand === null && rp.json.message.texte === phrase && rp.json.message.cartes.length === 1
      && erreurs.some((t) => /trace de l'annulation/.test(t)), `${rp.status} ${rp.corps} ${JSON.stringify(erreurs)}`);
  }

  // Sans clé du panneau : rien ne part, la phrase est rendue quand même.
  depotNeuf();
  porte.appels = [];
  porte.repondre = async () => new Response(JSON.stringify({ id: "t9", quand: 1 }));
  await prix(e, 18000000);
  const sansCle = await gestion(new Request(`https://gestion.essai.test/api/gestion/alix/actions/${lignes()[0].id}/annuler`, {
    method: "POST", headers: await parCookie(JULIEN), body: "{}",
  }), { ...envDe(MODULES_ALLUMES), GESTION_PANNEAU_CLE: "" }, { modules: MODULES_ALLUMES });
  const js = await sansCle.json();
  cas("…sans clé du panneau : 200, aucune trace envoyée, message.id null, la phrase rendue",
    sansCle.status === 200 && porte.appels.length === 0 && js.message?.id === null && js.message.texte === phrase, JSON.stringify(js));

  // Le socle qui dort : la réponse n'attend pas plus de 4 s ; la trace finit après la réponse, puis sa carte est rangée.
  depotNeuf();
  porte.appels = [];
  porte.repondre = () => new Promise((r) => setTimeout(() => r(new Response(JSON.stringify({ id: "t77", quand: 1797580099 }))), 5500));
  await prix(e, 18000000);
  const apres = [];
  const t0 = Date.now();
  const lente = await gestion(new Request(`https://gestion.essai.test/api/gestion/alix/actions/${lignes()[0].id}/annuler`, {
    method: "POST", headers: await parCookie(JULIEN), body: "{}",
  }), envDe(MODULES_ALLUMES), { modules: MODULES_ALLUMES, attendre: (p) => apres.push(p) });
  const duree = Date.now() - t0;
  const jl = await lente.json();
  cas("annulation_socle_endormi : 200 en moins de 5 s, message.id null, la phrase rendue, le bien remis",
    lente.status === 200 && duree < 5000 && jl.message?.id === null && jl.message.texte === phrase && leBien().annonce.prix === PRIX_DEPART.prix,
    `${duree} ms ${JSON.stringify(jl)}`);
  await Promise.all(apres);
  const rangeesTard = await cartesDesMessages(envDe(MODULES_ALLUMES), JULIEN, ["t77"]);
  cas("…la trace finit après la réponse, sa carte rangée", apres.length >= 1 && egal(rangeesTard.get("t77")?.cartes, [{ genre: "bien", ref: BIEN }]),
    JSON.stringify([...rangeesTard]));
}

// ── Alix sur les routes du panneau ──────────────────────────────

console.log("\nAlix sur les routes du panneau");
{
  depotNeuf();
  const e = alix("julien@essai.test", TOUR);
  const integ = await appel("GET", `/api/gestion/alix/actions?bien=${BIEN}`, { entetes: e });
  cas("une session d'Alix, compte de la liste : 404 par la garde", integ.status === 404);
  const session = { courtier: JULIEN, role: "admin", via: "alix" };
  const r1 = await alixRoute(new Request(`https://gestion.essai.test/api/gestion/alix/actions?bien=${BIEN}`), envDe(MODULES_ALLUMES), "/alix/actions", session);
  const r2 = await alixRoute(new Request("https://gestion.essai.test/api/gestion/alix/actions/a000000000000/annuler", { method: "POST", body: "{}" }),
    envDe(MODULES_ALLUMES), "/alix/actions/a000000000000/annuler", session);
  cas("…si elle passait la garde : 403 « Réservé à l'administrateur de l'agence. »", r1.status === 403 && r2.status === 403
    && (await r1.json()).erreur === "Réservé à l'administrateur de l'agence.");
}

// ── La conversation ─────────────────────────────────────────────

console.log("\nLa conversation");
{
  depotNeuf();
  const recherches = await baseRecherches({ RECHERCHES: db }, async () => []);
  const RID = "r0123456789";
  await creer(recherches, {
    id: RID, courtier: JULIEN, cree: "2026-12-18T10:00:00Z", modifie: "2026-12-18T10:00:00Z",
    client: { nom: "Essai", prenom: "Client", telephone: "", email: "", apporteur: "" },
    criteres: { types: [], communes: [], quartiers: [], indispensables: [], redhibitoires: [], devise: "CHF", budgetMax: 9000000 },
    suivi: { statut: "active" },
  });
  porte.repondre = async () => new Response(JSON.stringify({
    reponse: "Voici.", id: "m1", quand: 1797580800,
    cartes: [{ genre: "bien", ref: BIEN }, { genre: "bien", ref: "bien-inconnu" }, { genre: "client", ref: RID }, { genre: "client", ref: "r0000000000" },
      { genre: "autre", ref: "x" }, { genre: "bien", ref: "../x" }, "illisible"],
  }));
  const r = await appel("POST", "/api/gestion/alix/conversation", { corps: { texte: "Montre-moi le bien d'essai" } });
  // Lot 4 : la réponse porte aussi ses pièces et ses messages (vides ici).
  cas("conversation_cartes : 200, {reponse, id, quand, cartes, actions, pieces, messages}", r.status === 200
    && Object.keys(r.json).sort().join() === "actions,cartes,id,liste,messages,pieces,quand,reponse,voir" && egal(r.json.pieces, []) && egal(r.json.messages, [])
    && egal(r.json.actions, []) && r.entetes.get("cache-control") === "no-store", r.corps);
  cas("…la carte du bien complétée", egal(r.json?.cartes?.[0], {
    genre: "bien", ref: BIEN, titre: "Propriété d'essai off-market", commune: "Cologny", reference: "ESSA-I000", prix: "CHF 20’000’000",
    vignette: "/gestion/images/cologny-10-reception.jpg", masquee: false, archivee: false,
  }), JSON.stringify(r.json?.cartes?.[0]));
  cas("…la carte du client complétée", egal(r.json?.cartes?.[1], { genre: "client", ref: RID, nom: "Client Essai", budget: "CHF 9’000’000" }), JSON.stringify(r.json?.cartes?.[1]));
  cas("…les cartes inconnues ou illisibles retirées", r.json?.cartes?.length === 2);
  cas("…jamais l'adresse", !/adresse|Chemin d'essai/.test(r.corps));

  depotNeuf();
  porte.appels = [];
  porte.repondre = async (url, options) => {
    const recu = JSON.parse(options.body);
    const e = alix("julien@essai.test", recu.tour);
    const fait = await prix(e, 18000000);
    if (fait.status !== 200) throw new Error("la baisse n'est pas passée : " + fait.corps);
    return new Response(JSON.stringify({ reponse: "C'est fait.", id: "m7", quand: 1797580900, cartes: [] }));
  };
  const c = await appel("POST", "/api/gestion/alix/conversation", { corps: { texte: "Baisse le prix du bien d'essai à 18 millions" } });
  const action = c.json?.actions?.[0];
  cas("conversation_actions : l'action faite pendant le tour revient dans la réponse, annulable",
    c.status === 200 && c.json.actions.length === 1 && action.genre === "prix" && action.bien === BIEN && action.annulable === true && action.annulee === null
    && action.avantTexte === "CHF 20’000’000" && action.apresTexte === "CHF 18’000’000" && egal(action.avant, PRIX_DEPART), c.corps);
  cas("…le bien de l'action est dans les cartes, même si la porte n'en rend pas", egal(c.json?.cartes?.map((x) => [x.genre, x.ref, x.prix]), [["bien", BIEN, "CHF 18’000’000"]]));
  cas("…l'action est liée au message", lignes()[0]?.message === "m7");

  const tourEnvoye = porte.appels[0].corps.tour;
  porte.repondre = async () => new Response(JSON.stringify({
    messages: [
      { id: "m6", de: "greg", texte: "Baisse le prix du bien d'essai à 18 millions", quand: 1797580890 },
      { id: "m7", de: "alix", texte: "C'est fait.", quand: 1797580900 },
    ],
    suite: null,
  }));
  const h = await appel("GET", "/api/gestion/alix/conversation");
  const [m6, m7] = h.json?.messages || [];
  cas("…l'historique rattache l'action au message", h.status === 200 && m7?.actions?.length === 1 && m7.actions[0].id === action.id
    && egal(m7.cartes?.map((x) => x.ref), [BIEN]), h.corps);
  cas("…les autres messages ne changent pas de forme", Object.keys(m6 || {}).sort().join() === "de,id,quand,texte");

  porte.appels = [];
  porte.repondre = async () => new Response(JSON.stringify({ reponse: "Bien.", id: "m9", quand: 1797581000 }));
  await appel("POST", "/api/gestion/alix/conversation", { corps: { texte: "Un" } });
  await appel("POST", "/api/gestion/alix/conversation", { corps: { texte: "Deux" } });
  const [t1, t2] = porte.appels.map((a) => a.corps.tour);
  cas("le_tour_part_dans_le_corps : 32 hexadécimaux, différent à chaque POST", /^[0-9a-f]{32}$/.test(t1) && /^[0-9a-f]{32}$/.test(t2) && t1 !== t2 && t1 !== tourEnvoye
    && egal(Object.keys(porte.appels[0].corps).sort(), ["texte", "tour"]) && porte.appels[0].corps.texte === "Un");
}

// ── Un bien effacé pour de bon : ses gestes partent (lot 6, point resté du lot 2) ──
console.log("\nUn bien effacé");
{
  const gesteEtEffacer = async (modules) => {
    depotNeuf();
    const t = tour();
    await ouvrir(t);
    await prix(alix("julien@essai.test", t), 18000000);
    db.sqlite.prepare("INSERT INTO alix_actions (id, tour, compte, bien, genre, avant, apres, quand) VALUES ('a000000000001', ?, ?, 'autre-bien', 'prix', '{}', '{}', 1)").run(t, JULIEN);
    const avant = lignes().map((l) => l.bien);
    const r = await appel("DELETE", `/api/gestion/annonces/${BIEN}`, { modules });
    return { avant, status: r.status, apres: lignes().map((l) => l.bien) };
  };
  const a = await gesteEtEffacer(MODULES_ALLUMES);
  cas("gestes_du_bien_efface : ses lignes partent, celles des autres biens restent", a.status === 200 && egal(a.avant, [BIEN, "autre-bien"]) && egal(a.apres, ["autre-bien"]), JSON.stringify(a));
  const b = await gesteEtEffacer(MODULES_ETEINTS);
  cas("…module éteint : l'effacement ne touche pas à cette table", b.status === 200 && egal(b.apres, [BIEN, "autre-bien"]), JSON.stringify(b));
}

// ── Le nom d'un bien dans une phrase d'Alix (alix-noms.mjs, note « textes ») ──
{
  const { nomDuBien, deNom } = await import(pathToFileURL(path.join(ICI, "..", "templates", "myproperties", "gestion", "alix-noms.mjs")));
  const villa = nomDuBien({ categorie: "Villa", commune: "Cologny", titre: "Demeure", homonyme: false });
  const homo = nomDuBien({ categorie: "Villa", commune: "Cologny", titre: "Demeure de prestige avec vue sur le lac", homonyme: true });
  const appart = nomDuBien({ categorie: "Appartement", commune: "Anières" });
  const chateau = nomDuBien({ categorie: "Château", commune: "Founex" });
  const inconnu = nomDuBien({ categorie: "Péniche", commune: "Genève" });
  cas("nom_du_bien : « le chalet de Verbier »", nomDuBien({ categorie: "Chalet", commune: "Verbier" }).groupe === "le chalet de Verbier");
  cas("nom_du_bien : « la villa de Cologny », le titre seulement s'il y a un homonyme, l'élision, « du château »",
    villa.groupe === "la villa de Cologny" && villa.feminin
    && homo.groupe === "la villa de Cologny « Demeure de prestige avec vue sur le lac »"
    && appart.groupe === "l’appartement d’Anières" && !appart.feminin && deNom(appart) === "de l’appartement d’Anières"
    && deNom(chateau) === "du château de Founex" && inconnu.groupe === "le bien",
    JSON.stringify([villa, homo, appart, chateau, inconnu]));
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
