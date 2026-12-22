// La base des recherches des clients de Greg (vocal du 22.11.2026 ; Julien : « D1 séparée ») : une colonne par donnée
// de Greg, le suivi (statut, dernier contact, relance), les biens envoyés et le retour du client sur chacun, et les
// recherches rangées jusqu'ici dans R2 reprises une fois, puis retirées de R2.
//
// Usage : node tests/gestion-recherches-d1.test.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash, signer } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { CLE_CLIENTS, ecrireClients, lireClients } = await import(pathToFileURL(path.join(SITE, "gestion", "clients.mjs")));
const { fauxD1, fauxGithub, fauxR2, donneesDeTest } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const ORIGINE = "https://gestion.fourseasonsproperties.ch";
const CLE = "k".repeat(40);
const HASH = await fabriquerHash("mot-de-passe-de-test");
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
const alix = (email = "gl@fourseasonsgroup.ch") => ({ Authorization: `Bearer ${CLE}`, "X-Gestion-Compte": email });
async function appel(chemin, { methode = "GET", entetes = alix(), corps, e = env() } = {}) {
  const r = await worker.fetch(new Request(ORIGINE + chemin, {
    method: methode, headers: { ...(corps ? { "Content-Type": "application/json" } : {}), ...entetes },
    body: corps ? JSON.stringify(corps) : undefined,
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
fauxGithub(RACINE);

console.log("La reprise des recherches rangées dans R2");
{
  // Une recherche de l'ancienne forme (16.11.2026), chiffrée dans R2 avec le privé d'un bien.
  await ecrireClients(env(), {
    recherches: [{ id: "r0123456789", courtier: "gregory-lyonnet", cree: "2026-11-16T10:00:00.000Z", modifie: "2026-11-16T10:00:00.000Z",
      client: { nom: "Paul Ancien", telephone: "+41 79 000 00 00", email: "paul@exemple.ch" },
      criteres: { transaction: "vente", communes: ["Cologny"], types: ["maison"], budgetMin: 3000000, budgetMax: 5000000, devise: "CHF",
        chambres: 4, piscine: true, vue: "lac", mitoyen: false }, notes: "Ancienne" },
      // Une ligne incomplète (ni courtier, ni identifiant valable) : elle ne doit pas bloquer la reprise des autres.
      { id: "abimee", client: { nom: "Sans Courtier" }, criteres: {} }],
    biens: { "un-bien": { proprietaire: { nom: "Famille Test" }, partage: { mode: "direct" } } },
  });
  const liste = await appel("/api/gestion/clients");
  const paul = liste.corps?.recherches?.find((r) => r.id === "r0123456789");
  cas("l'ancienne recherche passe dans la base, avec ses critères", liste.status === 200 && paul?.client.nom === "Paul Ancien"
    && paul.criteres.budgetMax === 5000000 && paul.criteres.communes[0] === "Cologny" && paul.notes === "Ancienne");
  cas("piscine, vue sur le lac et « pas mitoyen » deviennent des critères de Greg",
    paul.criteres.indispensables.join() === "Piscine,Vue lac" && paul.criteres.redhibitoires.join() === "Maison mitoyenne"
    && paul.criteres.piscine === true && paul.criteres.vue === "lac" && paul.criteres.mitoyen === false);
  cas("son statut : active", paul.suivi.statut === "active");
  const abimee = liste.corps.recherches.find((r) => r.client.nom === "Sans Courtier");
  cas("une ligne incomplète est reprise aussi, confiée à Greg, avec un identifiant neuf", abimee?.courtier === "gregory-lyonnet" && /^r[0-9a-f]{10}$/.test(abimee.id));
  const reste = await lireClients(env());
  cas("R2 ne garde plus les recherches, mais garde le privé des biens", reste.recherches.length === 0 && reste.biens["un-bien"].proprietaire.nom === "Famille Test");
  cas("une seule fois : la reprise est notée", !!D1.sqlite.prepare("SELECT valeur FROM reglages WHERE cle = 'reprise_r2'").get());
}

console.log("Les colonnes de Greg");
const r = (await appel("/api/gestion/clients/recherches", { methode: "POST", corps: {
  client: { nom: "Martin", prenom: "Jeanne", telephone: "+41 79 123 45 67", email: "jeanne@exemple.ch", direct: false, apporteur: "Marc Dupont, Riviera Immobilier" },
  criteres: { transaction: "vente", types: ["Villa", "chalet", "hôtel", "inconnu"], communes: ["Cologny", "Vandœuvres"], quartiers: ["Ruth"],
    surface: 250, terrain: 1500, chambres: 4, sdb: 3, budgetIdeal: 4500000, budgetMax: 6000000, devise: "CHF",
    renovation: true, budgetHorsRenovation: 5000000, budgetRenovation: 800000,
    indispensables: ["Vue lac", "Piscine", "Jardin", "Ascenseur"], redhibitoires: ["Maison mitoyenne", "Route proche"],
    parking: 2, garage: 2, delai: "3 mois", financement: "a-confirmer", offMarket: true },
  suivi: { statut: "en-attente", dernierContact: "2026-11-20", relance: "2026-12-01" },
  notes: "Préfère le calme.",
} })).corps?.recherche;
cas("toutes les colonnes se gardent", r?.client.prenom === "Jeanne" && r.client.direct === false && r.client.apporteur === "Marc Dupont, Riviera Immobilier"
  && r.criteres.types.join() === "villa,chalet,hotel" && r.criteres.quartiers[0] === "Ruth" && r.criteres.terrain === 1500 && r.criteres.sdb === 3
  && r.criteres.budgetIdeal === 4500000 && r.criteres.renovation === true && r.criteres.budgetRenovation === 800000
  && r.criteres.indispensables.length === 4 && r.criteres.redhibitoires.length === 2 && r.criteres.parking === 2 && r.criteres.garage === 2
  && r.criteres.delai === "3-mois" && r.criteres.financement === "a-confirmer" && r.criteres.offMarket === true);
cas("le suivi : statut, dernier contact, relance", r.suivi.statut === "en-attente" && r.suivi.dernierContact === "2026-11-20" && r.suivi.relance === "2026-12-01");
cas("une colonne par donnée dans la base", (() => {
  const l = D1.sqlite.prepare("SELECT * FROM recherches WHERE id = ?").get(r.id);
  return l.prenom === "Jeanne" && l.contact_direct === 0 && l.budget_ideal === 4500000 && l.places_garage === 2 && l.statut === "en-attente"
    && l.relance === "2026-12-01" && JSON.parse(l.redhibitoires)[1] === "Route proche";
})());
const direct = (await appel(`/api/gestion/clients/recherches/${r.id}`, { methode: "PUT", corps: { client: { direct: true } } })).corps?.recherche;
cas("en contact direct, l'apporteur s'efface ; le reste du client demeure", direct.client.direct === true && direct.client.apporteur === "" && direct.client.prenom === "Jeanne");
const sansReno = (await appel(`/api/gestion/clients/recherches/${r.id}`, { methode: "PUT", corps: { criteres: { renovation: false } } })).corps?.recherche;
cas("sans rénovation, ses deux budgets s'effacent ; les autres critères demeurent", sansReno.criteres.budgetRenovation === null
  && sansReno.criteres.budgetHorsRenovation === null && sansReno.criteres.quartiers[0] === "Ruth" && sansReno.suivi.statut === "en-attente");
const conclue = (await appel(`/api/gestion/clients/recherches/${r.id}`, { methode: "PUT", corps: { suivi: { statut: "conclue" } } })).corps?.recherche;
cas("le statut change seul", conclue.suivi.statut === "conclue" && conclue.suivi.relance === "2026-12-01");
const ideal = await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "X" }, criteres: { budgetIdeal: 7, budgetMax: 5 } } });
cas("un budget idéal au-dessus du maximum, refusé", ideal.status === 400 && /idéal/.test(ideal.corps.erreur));
const valeurs = (await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "Z" }, criteres: { delai: "demain", financement: "peut-être" },
  suivi: { statut: "perdue", relance: "1er décembre" } } })).corps?.recherche;
cas("un délai, un financement, un statut ou une date inconnus ne s'enregistrent pas", valeurs.criteres.delai === null && valeurs.criteres.financement === null
  && valeurs.suivi.statut === "active" && valeurs.suivi.relance === null);

{
  // Flexible, avec une date limite ; la piscine existante ou possible (Greg, 09.12.2026).
  const f = (await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "F" },
    criteres: { delai: "flexible", delaiAvant: "2027-06-01", piscineVoulue: "piscinable" } } })).corps.recherche;
  cas("flexible : la date limite et la piscine se gardent", f.criteres.delai === "flexible" && f.criteres.delaiAvant === "2027-06-01"
    && f.criteres.piscineVoulue === "piscinable" && f.criteres.piscine === null);
  const relu = (await appel("/api/gestion/clients")).corps.recherches.find((x) => x.id === f.id);
  cas("relues de la base, la date limite et la piscine demeurent", relu.criteres.delaiAvant === "2027-06-01" && relu.criteres.piscineVoulue === "piscinable");
  const mois = (await appel(`/api/gestion/clients/recherches/${f.id}`, { methode: "PUT", corps: { criteres: { delai: "3-mois", piscineVoulue: "piscine" } } })).corps.recherche;
  cas("un autre délai efface la date limite ; une piscine existante filtre les biens", mois.criteres.delaiAvant === null && mois.criteres.piscine === true);
  const fausse = await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "G" }, criteres: { delai: "flexible", delaiAvant: "juin 2027" } } });
  cas("une date limite illisible est refusée", fausse.status === 400 && /date limite/.test(fausse.corps.erreur));
  for (const d of ["2027-02-31", "0000-06-01", "2027-13-01"]) {
    const r = await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "I" }, criteres: { delai: "flexible", delaiAvant: d } } });
    cas(`une date impossible (${d}) est refusée`, r.status === 400 && /date limite/.test(r.corps.erreur));
  }
  const passee = await appel(`/api/gestion/clients/recherches/${f.id}`, { methode: "PUT", corps: { criteres: { delai: "flexible", delaiAvant: "2020-01-01" } } });
  cas("une nouvelle date limite déjà passée est refusée", passee.status === 400 && /passée/.test(passee.corps.erreur));
  D1.sqlite.prepare("UPDATE recherches SET delai = 'flexible', delai_avant = '2020-01-01' WHERE id = ?").run(f.id);
  const gardee = await appel(`/api/gestion/clients/recherches/${f.id}`, { methode: "PUT", corps: { notes: "Toujours là" } });
  cas("une date limite passée qu'on ne change pas reste enregistrable", gardee.status === 200 && gardee.corps.recherche.criteres.delaiAvant === "2020-01-01");
  const choixGagne = (await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "J" },
    criteres: { piscineVoulue: "piscinable", indispensables: ["Piscine", "Jardin"] } } })).corps.recherche;
  cas("« Piscinable » gagne sur « piscine » dans les indispensables : pas de filtre", choixGagne.criteres.piscine === null && choixGagne.criteres.indispensables.includes("Piscine"));
  const inconnue = (await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "H" }, criteres: { piscineVoulue: "jacuzzi" } } })).corps.recherche;
  cas("un choix de piscine inconnu ne s'enregistre pas", inconnue.criteres.piscineVoulue === null);
}
{
  // Une base créée avant le 09.12.2026 reçoit les deux colonnes nouvelles, sans perdre ses lignes.
  const { fauxD1: neuve } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
  const vieille = await neuve();
  vieille.sqlite.exec("CREATE TABLE recherches (id TEXT PRIMARY KEY, courtier TEXT NOT NULL, cree TEXT NOT NULL, modifie TEXT NOT NULL, nom TEXT NOT NULL)");
  const { base, oublierBase } = await import(pathToFileURL(path.join(SITE, "gestion", "recherches-d1.mjs")));
  oublierBase();
  // Deux requêtes à la fois : la seconde trouve la colonne déjà ajoutée, sans erreur.
  const course = await Promise.allSettled([base({ RECHERCHES: vieille }, async () => []), (oublierBase(), base({ RECHERCHES: vieille }, async () => []))]);
  cas("deux migrations en même temps : aucune erreur", course.every((x) => x.status === "fulfilled"));
  const cols = vieille.sqlite.prepare("PRAGMA table_info(recherches)").all().map((c) => c.name);
  cas("une ancienne base reçoit delai_avant et piscine", cols.includes("delai_avant") && cols.includes("piscine"));
  oublierBase();
}
{
  // La fourchette de chambres (21.12.2026) : une base d'avant reçoit chambres_max, ses recherches restent là, sans maximum.
  const { fauxD1: neuve } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
  const { base, oublierBase, depuisLigne } = await import(pathToFileURL(path.join(SITE, "gestion", "recherches-d1.mjs")));
  const avant = await neuve();
  oublierBase();
  await base({ RECHERCHES: avant }, async () => []);
  avant.sqlite.exec("ALTER TABLE recherches DROP COLUMN chambres_max");
  avant.sqlite.exec("ALTER TABLE recherches DROP COLUMN civilite");
  avant.sqlite.prepare("INSERT INTO recherches (id, courtier, cree, modifie, nom, chambres) VALUES ('rabcdef0123', 'gregory-lyonnet', 'x', 'x', 'Ancienne', 4)").run();
  oublierBase();
  await base({ RECHERCHES: avant }, async () => []);
  const cols = avant.sqlite.prepare("PRAGMA table_info(recherches)").all().map((c) => c.name);
  const l = avant.sqlite.prepare("SELECT * FROM recherches WHERE id = 'rabcdef0123'").get();
  cas("une base d'avant reçoit chambres_max sans perdre ses recherches", cols.includes("chambres_max") && l?.nom === "Ancienne" && depuisLigne(l).criteres.chambres === 4 && depuisLigne(l).criteres.chambresMax === null);
  cas("colonne_ajoutee : …et civilite, une fois, sans civilité rendue", cols.filter((c) => c === "civilite").length === 1 && !("civilite" in depuisLigne(l).client));
  oublierBase();
}
{
  // Enregistrée puis relue : 5 à 6 chambres ; Alix change le minimum seul, au-dessus du maximum : le maximum s'efface.
  const p = (await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "Fourchette" }, criteres: { chambres: 5, chambresMax: 6 } } })).corps.recherche;
  const r = (await appel("/api/gestion/clients")).corps.recherches.find((x) => x.id === p.id);
  cas("la fourchette s'enregistre et se relit", p.criteres.chambres === 5 && p.criteres.chambresMax === 6 && r.criteres?.chambresMax === 6);
  const budget = (await appel(`/api/gestion/clients/recherches/${p.id}`, { methode: "PUT", corps: { criteres: { budgetMax: 3000000 } } })).corps.recherche;
  cas("un autre critère changé seul garde la fourchette", budget.criteres.chambres === 5 && budget.criteres.chambresMax === 6);
  const plus = (await appel(`/api/gestion/clients/recherches/${p.id}`, { methode: "PUT", corps: { criteres: { chambres: 7 } } }));
  cas("un minimum seul au-dessus du maximum efface le maximum", plus.status === 200 && plus.corps.recherche.criteres.chambres === 7 && plus.corps.recherche.criteres.chambresMax === null);
  const sous = (await appel(`/api/gestion/clients/recherches/${p.id}`, { methode: "PUT", corps: { criteres: { chambres: 4, chambresMax: 3 } } }));
  cas("un maximum sous le minimum est refusé", sous.status === 400);
}

{
  // Relecture du 22.11.2026 : un critère retiré des listes ne revient pas par les champs qu'on en déduit.
  const p = (await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "P" },
    criteres: { indispensables: ["Piscine", "Vue lac"], redhibitoires: ["Maison mitoyenne"] } } })).corps.recherche;
  const sans = (await appel(`/api/gestion/clients/recherches/${p.id}`, { methode: "PUT", corps: { criteres: { indispensables: ["Jardin"], redhibitoires: [] } } })).corps.recherche;
  cas("piscine, vue et « pas mitoyen » retirés restent retirés", sans.criteres.indispensables.join() === "Jardin" && sans.criteres.redhibitoires.length === 0
    && sans.criteres.piscine === null && sans.criteres.vue === null && sans.criteres.mitoyen === null);
}

console.log("Les biens envoyés et le retour du client");
const envoi = await appel(`/api/gestion/clients/recherches/${r.id}/envois`, { methode: "POST", corps: { reference: "FSP-1234", date: "2026-11-22" } });
const e1 = envoi.corps?.recherche?.envois?.[0];
cas("un bien envoyé se note, avec sa date", envoi.status === 201 && e1?.reference === "FSP-1234" && e1.envoye === "2026-11-22" && e1.retour === "");
cas("le dernier contact suit l'envoi", envoi.corps.recherche.suivi.dernierContact === "2026-11-22");
const retour = await appel(`/api/gestion/clients/recherches/${r.id}/envois/${e1.id}`, { methode: "PUT", corps: { retour: "Trop de travaux." } });
cas("le retour du client se note sur ce bien", retour.status === 200 && retour.corps.recherche.envois[0].retour === "Trop de travaux.");
{
  const sansDate = (await appel(`/api/gestion/clients/recherches/${r.id}/envois`, { methode: "POST", corps: { reference: "FSP-9" } })).corps.recherche;
  const geneve = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date());
  cas("sans date, l'envoi est du jour à Genève", sansDate.envois.some((e) => e.reference === "FSP-9" && e.envoye === geneve));
}
cas("sans référence, refusé", (await appel(`/api/gestion/clients/recherches/${r.id}/envois`, { methode: "POST", corps: {} })).status === 400);
const lea = alix("lea@fourseasonsproperties.ch");
cas("un courtier ne note rien sur la recherche d'un autre", (await appel(`/api/gestion/clients/recherches/${r.id}/envois`, { methode: "POST", entetes: lea, corps: { reference: "X" } })).status === 404
  && (await appel(`/api/gestion/clients/recherches/${r.id}/envois/${e1.id}`, { methode: "PUT", entetes: lea, corps: { retour: "X" } })).status === 404);
cas("la liste rend les envois", (await appel("/api/gestion/clients")).corps.recherches.find((x) => x.id === r.id).envois.length === 2);
await appel(`/api/gestion/clients/recherches/${r.id}`, { methode: "DELETE" });
cas("la recherche supprimée emporte ses envois", !D1.sqlite.prepare("SELECT 1 FROM envois WHERE recherche = ?").get(r.id));

console.log("Match : les correspondances");
{
  // Match est un geste de la gestion : Greg et Léa connectés, par leur cookie (Alix ne marque ni ne retire rien).
  const connecte = async (email) => {
    const r = await worker.fetch(new Request(ORIGINE + "/gestion/connexion", { method: "POST", body: new URLSearchParams({ email, pass: "mot-de-passe-de-test" }) }), env());
    return { Cookie: (r.headers.get("Set-Cookie") || "").split(";")[0], Origin: ORIGINE };
  };
  const greg = await connecte("gl@fourseasonsgroup.ch"), leaG = await connecte("lea@fourseasonsproperties.ch");
  const put = (corps, entetes = greg) => appel("/api/gestion/clients/correspondances", { methode: "PUT", entetes, corps });
  const CHENE = "chene-bougeries-maison-de-maitre-renovee-avec-piscine-et-jardin";
  const criteres = { transaction: "location", types: ["maison"], communes: ["Chêne-Bougeries"], budgetMin: 12000, budgetMax: 18000, devise: "CHF", periode: "mois" };
  const claire = (await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "Claire Match" }, criteres } })).corps.recherche;
  const premier = await appel("/api/gestion/clients/correspondances");
  const c1 = premier.corps?.correspondances?.find((c) => c.recherche === claire.id && c.slug === CHENE);
  cas("la paire recherche et bien apparaît dans Match", premier.status === 200 && !!c1 && !!c1.apparue && c1.ecartee === null);
  cas("même la toute première fois, les paires arrivent nouvelles (Julien, 14.12.2026)", c1.vue === null);
  const paolo = (await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "Paolo Match" }, criteres } })).corps.recherche;
  const second = (await appel("/api/gestion/clients/correspondances")).corps.correspondances;
  const c2 = second.find((c) => c.recherche === paolo.id && c.slug === CHENE);
  cas("une paire neuve arrive nouvelle, en tête de liste", !!c2 && c2.vue === null && second[0].apparue >= second[second.length - 1].apparue);
  cas("relire ne la duplique pas", D1.sqlite.prepare("SELECT COUNT(*) AS n FROM correspondances WHERE recherche = ? AND slug = ?").get(paolo.id, CHENE).n === 1);
  const vue = await put({ paires: [[paolo.id, CHENE]], vue: true });
  cas("Greg la regarde : vue", vue.status === 200 && !!(await appel("/api/gestion/clients/correspondances")).corps.correspondances.find((c) => c.recherche === paolo.id && c.slug === CHENE).vue);
  await put({ paires: [[paolo.id, CHENE]], ecartee: true });
  cas("écartée, elle le reste", !!(await appel("/api/gestion/clients/correspondances")).corps.correspondances.find((c) => c.recherche === paolo.id && c.slug === CHENE).ecartee);
  {
    // Écartée, elle quitte aussi la fiche du client, la liste de ses biens et le panneau Contacts du bien (Greg, 21.12.2026).
    const sesBiens = async () => (await appel("/api/gestion/clients")).corps.recherches.find((x) => x.id === paolo.id).biens;
    const duBien = async () => (await appel(`/api/gestion/annonces/${CHENE}/prive`)).corps.recherches.map((x) => x.id);
    const trouves = async () => (await appel(`/api/gestion/clients/recherches/${paolo.id}/biens`)).corps.biens.map((b) => b.slug);
    cas("écartée, le bien quitte la fiche du client", !(await sesBiens()).includes(CHENE));
    cas("écartée, le bien quitte la liste des biens de la recherche", !(await trouves()).includes(CHENE));
    cas("écartée, le client quitte le panneau Contacts du bien", !(await duBien()).includes(paolo.id) && (await duBien()).includes(claire.id));
    const modifiee = (await appel(`/api/gestion/clients/recherches/${paolo.id}`, { methode: "PUT", corps: { client: { nom: "Paolo Match" } } })).corps.recherche;
    cas("modifier la recherche ne fait pas revenir le bien écarté", !modifiee.biens.includes(CHENE));
    await put({ paires: [[paolo.id, CHENE]], ecartee: false });
    cas("« Annuler » remet le bien sur la fiche du client et dans le panneau du bien", (await sesBiens()).includes(CHENE) && (await duBien()).includes(paolo.id));
  }
  cas("« Annuler » la remet", (await appel("/api/gestion/clients/correspondances")).corps.correspondances.find((c) => c.recherche === paolo.id && c.slug === CHENE).ecartee === null);
  cas("un courtier ne touche pas aux paires d'un autre", (await put({ paires: [[paolo.id, CHENE]], ecartee: true }, leaG)).status === 404);
  cas("une paire à soi mêlée à celle d'un autre : rien ne change", (await put({ paires: [[paolo.id, CHENE]], vue: true }, leaG)).status === 404);
  cas("un courtier ne voit pas les paires d'un autre", !(await appel("/api/gestion/clients/correspondances", { entetes: leaG })).corps.correspondances.some((c) => c.recherche === paolo.id));
  cas("Alix ne marque pas Match", (await appel("/api/gestion/clients/correspondances", { methode: "PUT", corps: { paires: [[paolo.id, CHENE]], vue: true } })).status === 403);
  cas("sans paire ni geste : refusé", (await put({ paires: [] })).status === 400 && (await put({ paires: [[paolo.id, CHENE]] })).status === 400);
  cas("une paire mal formée (tableau pour slug) : refusée, pas d'erreur 500", (await put({ paires: [[paolo.id, ["x"]]], vue: true })).status === 400);
  // Valider : un envoi du bien, retiré si Greg annule.
  const valide = (await appel(`/api/gestion/clients/recherches/${claire.id}/envois`, { methode: "POST", corps: { slug: CHENE } })).corps.recherche;
  const ev = valide.envois.find((e) => e.slug === CHENE);
  cas("Valider note l'envoi du bien", !!ev);
  cas("Alix ne retire pas un envoi", (await appel(`/api/gestion/clients/recherches/${claire.id}/envois/${ev.id}`, { methode: "DELETE" })).status === 403);
  cas("Léa ne retire pas un envoi de Greg", (await appel(`/api/gestion/clients/recherches/${claire.id}/envois/${ev.id}`, { methode: "DELETE", entetes: leaG })).status === 404);
  const retire = await appel(`/api/gestion/clients/recherches/${claire.id}/envois/${ev.id}`, { methode: "DELETE", entetes: greg });
  cas("annuler Valider retire l'envoi", retire.status === 200 && !retire.corps.recherche.envois.some((e) => e.slug === CHENE));
  cas("un envoi d'une autre recherche ne se retire pas", (await appel(`/api/gestion/clients/recherches/${paolo.id}/envois/${ev.id}`, { methode: "DELETE", entetes: greg })).status === 404);
  // Le volume : une recherche sans critère répond à tous les biens ; Match en garde 60, en une seule écriture.
  const large = (await appel("/api/gestion/clients/recherches", { methode: "POST", corps: { client: { nom: "Sans Critère" }, criteres: {} } })).corps.recherche;
  const tout = await appel("/api/gestion/clients/correspondances");
  const n = tout.corps.correspondances.filter((c) => c.recherche === large.id).length;
  cas("une recherche sans critère : 60 biens au plus dans Match", tout.status === 200 && n === 60
    && D1.sqlite.prepare("SELECT COUNT(*) AS n FROM correspondances WHERE recherche = ?").get(large.id).n === 60);
  await appel(`/api/gestion/clients/recherches/${large.id}`, { methode: "DELETE" });
  // Un contact conclu ne cherche plus : ses paires quittent Match.
  await appel(`/api/gestion/clients/recherches/${paolo.id}`, { methode: "PUT", corps: { suivi: { statut: "conclue" } } });
  cas("un contact conclu sort de Match", !(await appel("/api/gestion/clients/correspondances")).corps.correspondances.some((c) => c.recherche === paolo.id));
  // Une chambre de moins ne va plus (Greg, 18.12.2026) : la paire déjà notée quitte Match et la liste des biens.
  const chene = (await appel(`/api/gestion/clients/recherches/${claire.id}/biens`)).corps.biens.find((b) => b.slug === CHENE);
  await appel(`/api/gestion/clients/recherches/${claire.id}`, { methode: "PUT", corps: { criteres: { ...criteres, chambres: chene.chambres + 1 } } });
  cas("une chambre de moins : la paire notée ne revient pas dans Match", !!D1.sqlite.prepare("SELECT 1 FROM correspondances WHERE recherche = ? AND slug = ?").get(claire.id, CHENE)
    && !(await appel("/api/gestion/clients/correspondances")).corps.correspondances.some((c) => c.recherche === claire.id && c.slug === CHENE)
    && !(await appel(`/api/gestion/clients/recherches/${claire.id}/biens`)).corps.biens.some((b) => b.slug === CHENE));
  await appel(`/api/gestion/clients/recherches/${claire.id}`, { methode: "PUT", corps: { criteres: { ...criteres, chambres: chene.chambres } } });
  cas("les chambres demandées : la paire revient", (await appel("/api/gestion/clients/correspondances")).corps.correspondances.some((c) => c.recherche === claire.id && c.slug === CHENE));
  await appel(`/api/gestion/clients/recherches/${claire.id}`, { methode: "DELETE" });
  cas("la recherche supprimée emporte ses paires", !D1.sqlite.prepare("SELECT 1 FROM correspondances WHERE recherche = ?").get(claire.id));
}

console.log("La colonne notes : écrite par la note de la fiche seule");
{
  // Étape 2 de l'espace Notes : l'ancien champ passe dans la note de la fiche (gestion/notes-d1.mjs). La base des
  // recherches ne l'écrit plus qu'à la reprise de R2 ; le comportement des routes (Alix, vieil onglet) est dans
  // gestion/clients.mjs et ses tests.
  const rd1 = await import(pathToFileURL(path.join(SITE, "gestion", "recherches-d1.mjs")));
  const ligne = (id) => D1.sqlite.prepare("SELECT * FROM recherches WHERE id = ?").get(id);
  const neuve = { id: "r00000000c1", courtier: "gregory-lyonnet", cree: "2026-12-14T10:00:00.000Z", modifie: "2026-12-14T10:00:00.000Z",
    client: { nom: "Colonne", prenom: "", telephone: "", email: "", apporteur: "" },
    criteres: { types: [], communes: [], quartiers: [], indispensables: [], redhibitoires: [], devise: "CHF" }, suivi: { statut: "active" }, notes: "Ne doit pas s'écrire" };
  await rd1.creer(D1, neuve);
  cas("creer() laisse les notes vides", ligne(neuve.id)?.notes === "" && ligne(neuve.id).nom === "Colonne");
  D1.sqlite.prepare("UPDATE recherches SET notes = 'Copie de la note' WHERE id = ?").run(neuve.id);
  await rd1.remplacer(D1, { ...neuve, client: { ...neuve.client, nom: "Colonne bis" }, notes: "Autre texte", modifie: "2026-12-14T11:00:00.000Z" });
  cas("remplacer() réécrit les autres colonnes sans toucher aux notes", ligne(neuve.id).nom === "Colonne bis" && ligne(neuve.id).modifie === "2026-12-14T11:00:00.000Z"
    && ligne(neuve.id).notes === "Copie de la note");
  cas("la reprise de R2 garde les notes (inserer)", ligne("r0123456789")?.notes === "Ancienne");
  await rd1.supprimer(D1, neuve.id);
}

console.log("Sans la base");
cas("sans la liaison RECHERCHES : 503", (await appel("/api/gestion/clients", { e: env({ RECHERCHES: undefined }) })).status === 503);
cas("sans la base, le privé d'un bien se lit quand même (R2)", await (async () => {
  const slug = JSON.parse(donneesDeTest(RACINE)).annonces.find((a) => a.courtier === "gregory-lyonnet").slug;
  const lu = await appel(`/api/gestion/annonces/${slug}/prive`, { e: env({ RECHERCHES: undefined }) });
  return lu.status === 200 && Array.isArray(lu.corps.recherches) && lu.corps.recherches.length === 0;
})());
cas("sans la base, enregistrer le privé d'un bien garde les recherches de R2 (relecture du 22.11.2026)", await (async () => {
  const R2b = fauxR2(), sansBase = env({ RECHERCHES: undefined, PHOTOS: R2b });
  await ecrireClients(sansBase, { recherches: [{ id: "r00000000aa", courtier: "gregory-lyonnet", client: { nom: "Gardée" }, criteres: {} }], biens: {} });
  const slug = JSON.parse(donneesDeTest(RACINE)).annonces.find((a) => a.courtier === "gregory-lyonnet").slug;
  const ecrit = await appel(`/api/gestion/annonces/${slug}/prive`, { methode: "PUT", corps: { commission: "3" }, e: sansBase });
  const relu = await lireClients(sansBase);
  return ecrit.status === 200 && relu.recherches.length === 1 && relu.recherches[0].client.nom === "Gardée" && relu.biens[slug].commission === 3;
})());
cas("aucune recherche dans R2 depuis la reprise", !(await lireClients(env())).recherches.length && R2.objets.has(CLE_CLIENTS));

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
