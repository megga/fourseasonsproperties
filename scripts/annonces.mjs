// Tirer le fichier des annonces de D1, le retoucher, le repousser sans écraser la gestion (tâche 15).
//
// ATTENTION : le fichier tiré contient en clair ce que la gestion ne montre jamais, les clés d'accès des mandats
// confidentiels (cle_acces) et les fiches enregistrées. Il se garde comme un secret, ne se commite pas (.gitignore
// écarte *.tire et *.version, pas <fichier>) et s'efface après la poussée. Les trois fichiers s'écrivent en 0600.
//
// tirer   GET /api/gestion/annonces/fichier : écrit <fichier>, sa version dans <fichier>.version et une copie du
//         tirage dans <fichier>.tire. Il refuse d'écraser un <fichier> retouché depuis son tirage (ou sans tirage à
//         côté), sauf avec --ecraser.
// pousser n'envoie que ce qui diffère de la copie du tirage (décision 15.7) : les annonces changées, ajoutées, retirées
//         ou passées de l'une à l'autre liste, l'ordre du fichier, et le reste (courtiers, facettes) s'il a changé. Il
//         demande d'abord l'essai (?essai=1), affiche une ligne par changement puis le compte, et n'écrit qu'après
//         « oui » au clavier ; --oui saute la question, pour un script. Le serveur garde ce que la gestion a enregistré
//         depuis le tirage sur les autres annonces, et refuse (409) une annonce qu'elle a changée aussi. Après une
//         écriture, tirer de nouveau (--ecraser) avant d'autres changements.
//
// L'adresse de la gestion est en https:, sauf localhost et 127.0.0.1 pour un essai ; une redirection est refusée,
// pour que le jeton ne parte jamais ailleurs.
//
// Le jeton se lit dans GESTION_JETON, l'adresse du compte administrateur au nom duquel le script agit dans
// GESTION_COMPTE (gestion/serveur.mjs, « Authorization: Jeton <jeton> » et « X-Gestion-Compte »).
//
// Usage :
//   node scripts/annonces.mjs tirer <url de la gestion> <fichier> [--ecraser]
//   node scripts/annonces.mjs pousser <url de la gestion> <fichier> [--oui]

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";

const ROUTE = "/api/gestion/annonces/fichier";
const LISTES = ["annonces", "masquees"];
const GENRES = { modifiee: "modifiée", ajoutee: "ajoutée", retiree: "retirée", deplacee: "déplacée" };

const entetes = (jeton, compte, autres = {}) => ({ Authorization: `Jeton ${jeton}`, "X-Gestion-Compte": compte, ...autres });
const adresse = (url, suite = "") => String(url).replace(/\/+$/, "") + ROUTE + suite;
const erreurDe = async (r) => (await r.json().catch(() => null))?.erreur || `réponse ${r.status}`;
const REFUS_401 = "jeton ou compte refusé (GESTION_JETON, GESTION_COMPTE d'un administrateur).";
const TIRER_DE_NOUVEAU = "Rien n'est écrit : tirer de nouveau.";

/** L'adresse refusée, ou null : https:, ou http: vers localhost et 127.0.0.1 seulement. */
function adresseRefusee(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return `Adresse illisible : ${url}`;
  }
  if (u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))) return null;
  return `Adresse refusée : ${url} (https: seulement).`;
}

/** Écrit un fichier lisible de son seul propriétaire : le mode à la création, puis chmod pour un fichier qui existait. */
function ecrirePrive(chemin, texte) {
  fs.writeFileSync(chemin, texte, { mode: 0o600 });
  fs.chmodSync(chemin, 0o600);
}

/** Tire le fichier : <fichier>, <fichier>.version et <fichier>.tire. Rend le code de sortie. */
export async function tirer({ url, fichier, jeton, compte, ecraser = false, appeler = fetch, ecrire = console.log }) {
  const refus = adresseRefusee(url);
  if (refus) {
    ecrire(refus);
    return 1;
  }
  // Un fichier retouché et pas encore poussé ne se perd pas sur un nouveau tirage.
  if (!ecraser && fs.existsSync(fichier)) {
    const tire = fs.existsSync(fichier + ".tire") ? fs.readFileSync(fichier + ".tire", "utf8") : null;
    if (fs.readFileSync(fichier, "utf8") !== tire) {
      ecrire(`${fichier} diffère de son tirage : rien n'est écrasé (--ecraser pour tirer quand même).`);
      return 1;
    }
  }
  const r = await appeler(adresse(url), { headers: entetes(jeton, compte), redirect: "error" });
  if (r.status !== 200) {
    ecrire(`Tirage refusé : ${r.status === 401 ? REFUS_401 : await erreurDe(r)}`);
    return 1;
  }
  const texte = await r.text();
  const version = r.headers.get("x-version") || "";
  ecrirePrive(fichier, texte);
  ecrirePrive(fichier + ".tire", texte);
  ecrirePrive(fichier + ".version", version + "\n");
  ecrire(`Tiré : ${JSON.parse(texte).annonces.length} annonces, version ${version}.`);
  return 0;
}

/** Le corps d'un PUT …/fichier : ce que `fichier` change depuis `copie`, le fichier tiré (gestion/serveur.mjs). */
export function changementsDuFichier(fichier, copie) {
  const tirees = new Map();
  for (const t of LISTES) for (const a of copie[t] || []) tirees.set(a.slug, { t, json: JSON.stringify(a) });
  const corps = { retirees: [], ajoutees: [] };
  const vus = new Set();
  for (const t of LISTES) {
    if (!Array.isArray(fichier[t])) {
      if (t === "annonces") corps.annonces = fichier[t];
      continue;
    }
    corps[t] = fichier[t].map((a) => {
      const slug = a?.slug;
      vus.add(slug);
      const tiree = tirees.get(slug);
      if (!tiree) corps.ajoutees.push(slug);
      return tiree && tiree.t === t && tiree.json === JSON.stringify(a) ? slug : a;
    });
  }
  for (const slug of tirees.keys()) if (!vus.has(slug)) corps.retirees.push(slug);
  // L'ordre de chaque liste, comparé à celui du tirage sur les slugs restés dans la liste : le serveur ne l'écrit que
  // s'il a changé ici.
  corps.ordre = LISTES.filter((t) => {
    if (!Array.isArray(fichier[t])) return false;
    const ici = new Set(fichier[t].map((a) => a?.slug));
    const avant = (copie[t] || []).map((a) => a.slug).filter((slug) => ici.has(slug));
    const dansLaCopie = new Set(avant);
    return JSON.stringify(fichier[t].map((a) => a?.slug).filter((slug) => dansLaCopie.has(slug))) !== JSON.stringify(avant);
  });
  const reste = (d) => JSON.stringify(Object.entries(d).filter(([cle]) => !LISTES.includes(cle)));
  if (reste(fichier) !== reste(copie)) corps.reste = Object.fromEntries(Object.entries(fichier).map(([cle, v]) => [cle, LISTES.includes(cle) ? null : v]));
  return corps;
}

/** Pousse le fichier après l'essai et la réponse « oui » (ou --oui). Rend le code de sortie. */
export async function pousser({ url, fichier, jeton, compte, oui = false, appeler = fetch, demander = question, ecrire = console.log }) {
  const refus = adresseRefusee(url);
  if (refus) {
    ecrire(refus);
    return 1;
  }
  let donnees;
  try {
    donnees = JSON.parse(fs.readFileSync(fichier, "utf8"));
  } catch {
    ecrire(`${fichier} n'est pas du JSON : rien n'est envoyé.`);
    return 1;
  }
  let version, copie;
  try {
    version = fs.readFileSync(fichier + ".version", "utf8").trim();
    copie = JSON.parse(fs.readFileSync(fichier + ".tire", "utf8"));
  } catch {
    ecrire(`Ni version ni copie du tirage à côté de ${fichier} : tirer le fichier d'abord (node scripts/annonces.mjs tirer).`);
    return 1;
  }
  const corps = JSON.stringify(changementsDuFichier(donnees, copie));
  const envoyer = (suite) => appeler(adresse(url, suite), {
    method: "PUT", headers: entetes(jeton, compte, { "Content-Type": "application/json", "x-version": version }), body: corps, redirect: "error",
  });

  const r = await envoyer("?essai=1");
  if (r.status !== 200) {
    ecrire(`Essai refusé : ${r.status === 401 ? REFUS_401 : await erreurDe(r)}`);
    return 1;
  }
  const { changements, conflits } = await r.json();
  for (const c of changements) {
    ecrire(`  ${c.titre || c.slug} (${c.slug}) : ${GENRES[c.genre] || c.genre}${c.champs.length ? `, ${c.champs.join(", ")}` : ""}`);
  }
  if (conflits.length) {
    ecrire(`Changé dans la gestion depuis le tirage : ${conflits.join(", ")}. ${TIRER_DE_NOUVEAU}`);
    return 1;
  }
  if (!changements.length) {
    ecrire("Aucun changement.");
    return 0;
  }
  ecrire(`${changements.length} changement${changements.length > 1 ? "s" : ""}.`);
  if (!oui && (await demander("Écrire ? (oui/non) ")).trim() !== "oui") {
    ecrire("Rien n'est écrit.");
    return 1;
  }
  const ecrit = await envoyer("");
  if (ecrit.status === 409) {
    const slugs = (await ecrit.json().catch(() => ({}))).slugs || [];
    ecrire(`Changé dans la gestion pendant la poussée${slugs.length ? ` : ${slugs.join(", ")}` : ""}. ${TIRER_DE_NOUVEAU}`);
    return 1;
  }
  if (ecrit.status !== 200) {
    ecrire(`Écriture refusée : ${ecrit.status === 401 ? REFUS_401 : await erreurDe(ecrit)}`);
    return 1;
  }
  ecrire(`Écrit : version ${(await ecrit.json()).version}. Tirer de nouveau (--ecraser) avant d'autres changements.`);
  return 0;
}

async function question(texte) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(texte);
  } finally {
    rl.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const oui = args.includes("--oui");
  const ecraser = args.includes("--ecraser");
  const [action, url, fichier, ...trop] = args.filter((a) => a !== "--oui" && a !== "--ecraser");
  if (!["tirer", "pousser"].includes(action) || !url || !fichier || trop.length || (oui && action !== "pousser") || (ecraser && action !== "tirer")) {
    console.error("usage : node scripts/annonces.mjs tirer <url de la gestion> <fichier> [--ecraser]");
    console.error("        node scripts/annonces.mjs pousser <url de la gestion> <fichier> [--oui]");
    process.exit(2);
  }
  const jeton = process.env.GESTION_JETON || "";
  const compte = process.env.GESTION_COMPTE || "";
  if (!jeton || !compte) {
    console.error("annonces : GESTION_JETON et GESTION_COMPTE sont demandés.");
    process.exit(2);
  }
  const outils = { url, fichier, jeton, compte };
  process.exit(action === "tirer" ? await tirer({ ...outils, ecraser }) : await pousser({ ...outils, oui }));
}
