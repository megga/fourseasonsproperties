// Le Worker des tâches (tâche 14) : la sauvegarde de nuit dans R2 et le taux de la BCE relu chaque jour ouvré.
//
// Un faux D1 (le SQLite de Node) chargé des fichiers de config/ que D1 tient, un faux R2 en mémoire, un faux fetch.
// versionDe et tauxDe gardent leur valeur en mémoire (rendu/source.mjs) : chaque lecture passe une heure qui
// avance de 3 secondes, au-delà de la garde de la version.
//
// Usage : node tests/taches.test.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { fauxD1, fauxR2, texteFige } from "./gestion-faux.mjs";
import { SCHEMA, preparer, chargerD1 } from "../templates/myproperties/gestion/annonces-d1.mjs";
import { CHEMIN_DONNEES, CHEMINS_D1, ETAT_SHAS, SITES, noterImport } from "../templates/myproperties/gestion/depot.mjs";
import { AED_PAR_USD } from "../templates/myproperties/rendu/devises.mjs";
import { tauxDe as tauxGarde, versionDe as versionGardee } from "../templates/myproperties/rendu/source.mjs";
import { BCE, relireTaux, sauvegarder } from "../templates/myproperties/gestion/sauvegarde.mjs";
import travail, { CRONS, tache } from "../workers/taches/index.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}
async function leve(f) {
  try {
    await f();
    return false;
  } catch {
    return true;
  }
}

// L'heure passée à versionDe : chaque lecture dépasse la garde de 2 secondes.
let maintenant = Date.UTC(2026, 11, 18, 2);
const versionDe = (db) => versionGardee(db, (maintenant += 3000));
const tauxDe = async (db) => tauxGarde(db, await versionDe(db));
const lireTexte = async (r2, cle) => (await r2.get(cle)).text();

// Les fichiers que D1 tient, tels que tests/reference/donnees/ les fige.
const TEXTES = Object.fromEntries(CHEMINS_D1.map((c) => [c, texteFige(RACINE, c)]));
const texte = TEXTES[CHEMIN_DONNEES];
async function baseChargee() {
  const db = await fauxD1();
  await preparer(db);
  await chargerD1(db, TEXTES, SITES);
  await noterImport(db, Object.fromEntries(CHEMINS_D1.map((c) => [c, "sha-" + c])));
  return db;
}
/** Un faux R2 qui garde déjà ces clés. */
function r2Avec(...cles) {
  const r2 = fauxR2();
  for (const cle of cles) r2.objets.set(cle, { octets: new TextEncoder().encode("{}"), type: "application/json" });
  return r2;
}
const xml = (date, usd, chf) => `<Cube time="${date}"><Cube currency="USD" rate="${usd}"/><Cube currency="CHF" rate="${chf}"/></Cube>`;
const bce = (corps, status = 200) => async () => new Response(corps, { status });

console.log("Le faux R2");
{
  const r2 = fauxR2();
  await r2.put("essai.json", '{"é":1}');
  const o = await r2.get("essai.json");
  cas("une chaîne s'écrit en octets, comme dans R2", o.size === new TextEncoder().encode('{"é":1}').length && (await o.text()) === '{"é":1}' && (await o.json())["é"] === 1);
  await r2.put("octets", new Uint8Array([1, 2, 3]));
  cas("des octets restent des octets", (await r2.get("octets")).size === 3 && (await r2.get("octets")).body.length === 3);
}

console.log("La sauvegarde");
const db = await baseChargee();
const r2 = fauxR2();
const s = await sauvegarder(db, r2, new Date("2026-12-18T02:00:00Z"));
cas("la sauvegarde porte la date de Genève", s.cle === "sauvegardes/annonces/2026-12-18.json");
cas("elle rend le fichier à l'octet près", JSON.parse(await lireTexte(r2, s.cle))[CHEMIN_DONNEES] === texte);
const sauvee = JSON.parse(await lireTexte(r2, s.cle));
cas("elle porte les cinq fichiers que D1 tient, chacun à l'octet près, et rien d'autre sans taux",
  JSON.stringify(Object.keys(sauvee)) === JSON.stringify(CHEMINS_D1) && CHEMINS_D1.every((c) => sauvee[c] === TEXTES[c]));
cas("octets : la taille écrite", s.octets === (await r2.get(s.cle)).size && s.octets > texte.length);
cas("après 90 jours, elle s'efface", (await sauvegarder(db, r2Avec("sauvegardes/annonces/2026-09-01.json"), new Date("2026-12-18T02:00:00Z"))).effacees === 1);
{
  const r = r2Avec("sauvegardes/annonces/2026-09-18.json", "sauvegardes/annonces/2026-09-19.json", "sauvegardes/annonces/2026-12-17.json",
    "sauvegardes/annonces/notes.txt", "sauvegardes/autre/2020-01-01.json", "photo-2020-01-01.jpg");
  const n = await sauvegarder(db, r, new Date("2026-12-18T02:00:00Z"));
  const restent = [...r.objets.keys()].sort();
  cas("91 jours s'effacent, 90 jours restent (sur la date de la clé)", n.effacees === 1 && !restent.includes("sauvegardes/annonces/2026-09-18.json")
    && restent.includes("sauvegardes/annonces/2026-09-19.json") && restent.includes("sauvegardes/annonces/2026-12-17.json"));
  cas("rien d'autre n'est effacé", ["sauvegardes/annonces/notes.txt", "sauvegardes/autre/2020-01-01.json", "photo-2020-01-01.jpg"].every((k) => restent.includes(k)));
}
{
  // 23 h 30 à Genève le 17 décembre, 22 h 30 UTC : la date est celle de Genève, pas celle d'UTC.
  const tard = await sauvegarder(db, fauxR2(), new Date("2026-12-17T23:30:00Z"));
  // L'été, Genève est à UTC+2 : 1 h UTC le 1er juillet, 3 h à Genève.
  const ete = await sauvegarder(db, fauxR2(), new Date("2026-06-30T22:30:00Z"));
  cas("la date suit le fuseau de Genève, hiver comme été", tard.cle.endsWith("2026-12-18.json") && ete.cle.endsWith("2026-07-01.json"));
}
{
  const vide = await fauxD1();
  for (const sql of SCHEMA) await vide.prepare(sql).run();
  let r = null;
  const ok = !(await leve(async () => { r = await sauvegarder(vide, fauxR2(), new Date("2026-12-18T02:00:00Z")); }));
  cas("une base neuve, sans import : la sauvegarde ne lève pas et range ce qui existe", ok && r?.cle === "sauvegardes/annonces/2026-12-18.json");
}

console.log("Le taux");
cas("relireTaux lit l'adresse de la BCE", await (async () => {
  const lues = [];
  await relireTaux(db, async (url) => { lues.push(String(url)); return new Response(xml("2026-12-16", "1.05", "0.93")); });
  return lues.length === 1 && lues[0] === BCE && BCE === "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
})());
const ancien = await tauxDe(db);
cas("l'ancien taux est rangé", ancien?.date === "2026-12-16" && ancien.EUR === 0.93);
const avantEchec = await versionDe(db);
cas("un taux illisible garde l'ancien", (await relireTaux(db, async () => new Response("", { status: 500 }))).ok === false && (await tauxDe(db)).EUR === ancien.EUR && (await tauxDe(db)).date === ancien.date);
cas("un XML sans CHF garde l'ancien", (await relireTaux(db, bce('<Cube time="2026-12-18"><Cube currency="USD" rate="1.1"/></Cube>'))).ok === false
  && (await tauxDe(db)).date === ancien.date);
cas("un cours hors des bornes garde l'ancien", (await relireTaux(db, bce(xml("2026-12-18", "1.1", "9.244")))).ok === false && (await tauxDe(db)).EUR === ancien.EUR);
cas("une BCE injoignable garde l'ancien", (await relireTaux(db, async () => { throw new Error("réseau"); })).ok === false && (await tauxDe(db)).date === ancien.date);
cas("un échec n'avance pas la version", (await versionDe(db)) === avantEchec);

// La BCE donne, pour un euro, CHF 0.9244 et USD 1.1 ; le site lit {date, EUR, AED} en francs pour une unité.
const avant = await versionDe(db);
const ok = await relireTaux(db, async () => new Response(`<Cube time="2026-12-18"><Cube currency="USD" rate="1.1"/><Cube currency="CHF" rate="0.9244"/></Cube>`));
cas("un nouveau taux est rangé", ok.ok === true);
cas("un nouveau taux rafraîchit les pages", (await versionDe(db)) === avant + 1);
const t = await tauxDe(db);
cas("le {USD, CHF} de la BCE est converti comme config/myproperties-taux.json", Object.keys(t).sort().join() === "AED,EUR,date" && t.date === "2026-12-18" && t.EUR === 0.9244 && t.AED === Math.round(0.9244 / (1.1 * 3.6725) * 1e5) / 1e5);
cas("AED vaut 0.22883, comme lire_bce de Python, et AED_PAR_USD est celui du rendu", t.AED === 0.22883 && AED_PAR_USD === 3.6725);
cas("les clés dans l'ordre de config/myproperties-taux.json", Object.keys(t).join() === Object.keys(JSON.parse(fs.readFileSync(path.join(RACINE, "config", "myproperties-taux.json"), "utf8"))).join());
{
  const v = await versionDe(db);
  await relireTaux(db, async () => new Response(`<Cube time="2026-12-18"><Cube currency="USD" rate="1.1"/><Cube currency="CHF" rate="0.9244"/></Cube>`));
  cas("le même taux relu n'avance pas la version", (await versionDe(db)) === v);
}
{
  const r = fauxR2();
  const s2 = await sauvegarder(db, r, new Date("2026-12-19T02:00:00Z"));
  const sauvee2 = JSON.parse(await lireTexte(r, s2.cle));
  cas("la sauvegarde porte le taux quand il existe", JSON.stringify(Object.keys(sauvee2)) === JSON.stringify([...CHEMINS_D1, "taux"]) && JSON.parse(sauvee2.taux).EUR === 0.9244);
  // Une sauvegarde se recharge telle quelle par chargerD1.
  const autre = await fauxD1();
  await preparer(autre);
  await chargerD1(autre, sauvee2, SITES);
  const r3 = fauxR2();
  const s3 = await sauvegarder(autre, r3, new Date("2026-12-19T02:00:00Z"));
  const relue = JSON.parse(await lireTexte(r3, s3.cle));
  cas("une sauvegarde rechargée par chargerD1 rend la même sauvegarde", JSON.stringify(relue) === JSON.stringify(sauvee2));
}
{
  const neuve = await fauxD1();
  for (const sql of SCHEMA) await neuve.prepare(sql).run();
  const r = await relireTaux(neuve, bce(xml("2026-12-18", "1.1", "0.9244")));
  cas("une base neuve (sans etat.version) : relireTaux la prépare et range le taux", r.ok === true && (await tauxDe(neuve))?.EUR === 0.9244);
}

console.log("Le Worker");
const config = fs.readFileSync(path.join(RACINE, "workers", "taches", "wrangler.jsonc"), "utf8");
cas("wrangler.jsonc porte les trois crons, sans identifiant de base", ["0 1 * * *", "0 2 * * *", "30 15 * * 1-5"].every((c) => config.includes(`"${c}"`))
  && !/database_id|account_id|bucket_name/.test(config));
cas("les crons du Worker sont ceux de wrangler.jsonc", [CRONS.nuitEte, CRONS.nuitHiver, CRONS.taux].every((c) => config.includes(`"${c}"`)));
{
  const base = await baseChargee();
  const env = { ANNONCES: base, PHOTOS: fauxR2() };
  const cles = () => [...env.PHOTOS.objets.keys()];
  await tache("0 1 * * *", new Date("2026-12-18T01:00:00Z"), env);
  cas("l'hiver, le cron de 1 h UTC (2 h à Genève) ne sauvegarde pas", cles().length === 0);
  await tache("0 2 * * *", new Date("2026-12-18T02:00:00Z"), env);
  cas("l'hiver, le cron de 2 h UTC (3 h à Genève) sauvegarde", JSON.stringify(cles()) === '["sauvegardes/annonces/2026-12-18.json"]');
  await tache("0 2 * * *", new Date("2026-07-01T02:00:00Z"), env);
  cas("l'été, le cron de 2 h UTC (4 h à Genève) ne sauvegarde pas", cles().length === 1);
  await tache("0 1 * * *", new Date("2026-07-01T01:00:00Z"), env);
  cas("l'été, le cron de 1 h UTC (3 h à Genève) sauvegarde", cles().includes("sauvegardes/annonces/2026-07-01.json"));
  // scheduled(), comme Cloudflare l'appelle.
  const env2 = { ANNONCES: base, PHOTOS: fauxR2() };
  await travail.scheduled({ cron: "0 2 * * *", scheduledTime: Date.parse("2026-12-20T02:00:00Z") }, env2, { waitUntil() {} });
  cas("scheduled() lit le cron et l'heure prévue", [...env2.PHOTOS.objets.keys()].join() === "sauvegardes/annonces/2026-12-20.json");
  const lues = [];
  await tache("30 15 * * 1-5", new Date("2026-12-18T15:30:00Z"), env, async (url) => { lues.push(url); return new Response(xml("2026-12-18", "1.2", "0.95")); });
  cas("le cron du taux relit la BCE et range le taux", lues.length === 1 && (await tauxDe(base)).EUR === 0.95);
}
{
  // Une base en bascule, avant l'import (export:shas absent, sans TAUX_SANS_IMPORT) : la sauvegarde part (elle
  // n'écrit rien dans D1), le taux non, et le journal reste vide pour l'import.
  const base = await fauxD1();
  await preparer(base);
  const env = { ANNONCES: base, PHOTOS: fauxR2() };
  const lues = [];
  await tache("0 2 * * *", new Date("2026-12-18T02:00:00Z"), env);
  await tache("30 15 * * 1-5", new Date("2026-12-18T15:30:00Z"), env, async (url) => { lues.push(url); return new Response(xml("2026-12-18", "1.2", "0.95")); });
  const journal = (await base.prepare("SELECT COUNT(*) AS n FROM journal").first()).n;
  const shas = await base.prepare("SELECT valeur FROM etat WHERE cle = ?").bind(ETAT_SHAS).first();
  cas("en bascule, sans import : la sauvegarde part, le taux non, le journal reste vide",
    [...env.PHOTOS.objets.keys()].join() === "sauvegardes/annonces/2026-12-18.json" && lues.length === 0 && journal === 0 && shas === null);
}
{
  // Un nouveau client : jamais d'import, TAUX_SANS_IMPORT posé par nouveau-client.mjs. La sauvegarde part, le taux aussi.
  const base = await fauxD1();
  for (const sql of SCHEMA) await base.prepare(sql).run();
  const env = { ANNONCES: base, PHOTOS: fauxR2(), TAUX_SANS_IMPORT: "oui" };
  const lues = [];
  await tache("0 2 * * *", new Date("2026-12-18T02:00:00Z"), env);
  await tache("30 15 * * 1-5", new Date("2026-12-18T15:30:00Z"), env, async (url) => { lues.push(url); return new Response(xml("2026-12-18", "1.2", "0.95")); });
  cas("nouveau client sans import : la sauvegarde part, le taux aussi",
    [...env.PHOTOS.objets.keys()].join() === "sauvegardes/annonces/2026-12-18.json" && lues.length === 1 && (await tauxDe(base))?.EUR === 0.95);
}
cas("un cron inconnu lève", await leve(() => tache("0 9 * * *", new Date("2026-12-18T09:00:00Z"), { ANNONCES: null, PHOTOS: null })));

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
