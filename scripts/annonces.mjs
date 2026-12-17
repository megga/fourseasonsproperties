// Tirer le fichier des annonces de D1, le retoucher, le repousser sans écraser la gestion (tâche 15).
//
// ATTENTION : le fichier tiré contient en clair ce que la gestion ne montre jamais, les clés d'accès des mandats
// confidentiels (cle_acces) et les fiches enregistrées. Il se garde comme un secret et ne se commite pas.
//
// tirer   GET /api/gestion/annonces/fichier : écrit <fichier>, sa version dans <fichier>.version et une copie du
//         tirage dans <fichier>.tire.
// pousser n'envoie que ce qui diffère de la copie du tirage (décision 15.7) : les annonces changées, ajoutées, retirées
//         ou passées de l'une à l'autre liste, l'ordre du fichier, et le reste (courtiers, facettes) s'il a changé. Il
//         demande d'abord l'essai (?essai=1), affiche une ligne par changement puis le compte, et n'écrit qu'après
//         « oui » au clavier ; --oui saute la question, pour un script. Le serveur garde ce que la gestion a enregistré
//         depuis le tirage sur les autres annonces, et refuse (409) une annonce qu'elle a changée aussi. Après une
//         écriture, tirer de nouveau avant d'autres changements.
//
// Le jeton se lit dans GESTION_JETON, l'adresse du compte administrateur au nom duquel le script agit dans
// GESTION_COMPTE (gestion/serveur.mjs, « Authorization: Jeton <jeton> » et « X-Gestion-Compte »).
//
// Usage :
//   node scripts/annonces.mjs tirer <url de la gestion> <fichier>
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

/** Tire le fichier : <fichier>, <fichier>.version et <fichier>.tire. Rend le code de sortie. */
export async function tirer({ url, fichier, jeton, compte, appeler = fetch, ecrire = console.log }) {
  const r = await appeler(adresse(url), { headers: entetes(jeton, compte) });
  if (r.status !== 200) {
    ecrire(`Tirage refusé : ${await erreurDe(r)}`);
    return 1;
  }
  const texte = await r.text();
  const version = r.headers.get("x-version") || "";
  fs.writeFileSync(fichier, texte);
  fs.writeFileSync(fichier + ".tire", texte);
  fs.writeFileSync(fichier + ".version", version + "\n");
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
  const reste = (d) => JSON.stringify(Object.entries(d).filter(([cle]) => !LISTES.includes(cle)));
  if (reste(fichier) !== reste(copie)) corps.reste = Object.fromEntries(Object.entries(fichier).map(([cle, v]) => [cle, LISTES.includes(cle) ? null : v]));
  return corps;
}

/** Pousse le fichier après l'essai et la réponse « oui » (ou --oui). Rend le code de sortie. */
export async function pousser({ url, fichier, jeton, compte, oui = false, appeler = fetch, demander = question, ecrire = console.log }) {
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
    method: "PUT", headers: entetes(jeton, compte, { "Content-Type": "application/json", "x-version": version }), body: corps,
  });

  const r = await envoyer("?essai=1");
  if (r.status !== 200) {
    ecrire(`Essai refusé : ${await erreurDe(r)}`);
    return 1;
  }
  const { changements, conflits } = await r.json();
  for (const c of changements) {
    ecrire(`  ${c.titre || c.slug} (${c.slug}) : ${GENRES[c.genre] || c.genre}${c.champs.length ? `, ${c.champs.join(", ")}` : ""}`);
  }
  if (conflits.length) {
    ecrire(`Changé dans la gestion depuis le tirage : ${conflits.join(", ")}. Rien n'est écrit : tirer de nouveau.`);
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
    const refus = await ecrit.json().catch(() => ({}));
    ecrire(`Refusé : ${refus.erreur || "conflit"} ${(refus.slugs || []).join(", ")}`.trim());
    return 1;
  }
  if (ecrit.status !== 200) {
    ecrire(`Écriture refusée : ${await erreurDe(ecrit)}`);
    return 1;
  }
  ecrire(`Écrit : version ${(await ecrit.json()).version}. Tirer de nouveau avant d'autres changements.`);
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
  const [action, url, fichier, ...trop] = args.filter((a) => a !== "--oui");
  if (!["tirer", "pousser"].includes(action) || !url || !fichier || trop.length) {
    console.error("usage : node scripts/annonces.mjs tirer|pousser <url de la gestion> <fichier> [--oui]");
    process.exit(2);
  }
  const jeton = process.env.GESTION_JETON || "";
  const compte = process.env.GESTION_COMPTE || "";
  if (!jeton || !compte) {
    console.error("annonces : GESTION_JETON et GESTION_COMPTE sont demandés.");
    process.exit(2);
  }
  const outils = { url, fichier, jeton, compte };
  process.exit(action === "tirer" ? await tirer(outils) : await pousser({ ...outils, oui }));
}
