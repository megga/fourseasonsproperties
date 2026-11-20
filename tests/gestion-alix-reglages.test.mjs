// Les paramètres d'Alix réglés par Greg dans la gestion (lot 8, 19.11.2026) : rangés chiffrés dans R2, lus par Alix
// avec sa clé, changés par l'administrateur seulement.
//
// Usage : node tests/gestion-alix-reglages.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { fauxGithub, fauxR2, fauxGemini } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const GESTION = "https://gestion.fourseasonsproperties.ch";
const MDP = "mot-de-passe-de-test";
const COMPTES = [{ courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: await fabriquerHash(MDP) },
  { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: await fabriquerHash(MDP) }];
const CLE = "k".repeat(40);
const R2 = fauxR2();
const env = () => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30),
  GESTION_ALIX_CLE: CLE, GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch", PHOTOS: R2, ASSETS: { fetch: () => new Response("absent", { status: 404 }) },
});
const req = (chemin, options = {}) => new Request(GESTION + chemin, options);
const connexion = await worker.fetch(req("/gestion/connexion", { method: "POST", body: new URLSearchParams({ email: "gl@fourseasonsgroup.ch", pass: MDP }) }), env());
const ENTETES = { Cookie: (connexion.headers.get("Set-Cookie") || "").split(";")[0], Origin: GESTION, "Content-Type": "application/json" };

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

let gh;
async function appel(methode, entetes, corps) {
  const r = await worker.fetch(req("/api/gestion/alix/reglages", { method: methode, headers: { "Content-Type": "application/json", ...entetes }, body: corps == null ? undefined : JSON.stringify(corps) }), env());
  return { status: r.status, corps: await r.json().catch(() => null) };
}

const gemini = fauxGemini();
gh = fauxGithub(RACINE);
const greg = ENTETES;
const lea = { Cookie: (await (await worker.fetch(req("/gestion/connexion", { method: "POST", body: new URLSearchParams({ email: "lea@fourseasonsproperties.ch", pass: MDP }) }), env())).headers.get("Set-Cookie") || "").split(";")[0], Origin: GESTION };
const alix = { Authorization: `Bearer ${CLE}`, "X-Gestion-Compte": "gl@fourseasonsgroup.ch" };

console.log("Les paramètres d'Alix");
let r = await appel("GET", greg);
cas("aucun réglage au départ : Alix garde sa version", r.status === 200 && JSON.stringify(r.corps.reglages) === "{}" && r.corps.choix.modele.length === 3);
r = await appel("PUT", greg, { voix_vitesse: 0.9, reactions: false, humeur: "aucune", bonjour: null, modele: "claude-opus-5-5" });
cas("Greg les change", r.status === 200 && r.corps.reglages.voix_vitesse === 0.9 && r.corps.reglages.reactions === false && r.corps.reglages.bonjour === null);
cas("rangés chiffrés dans R2", R2.objets.has("acces/alix-reglages.json") && !new TextDecoder().decode(R2.objets.get("acces/alix-reglages.json").octets).includes("opus"));
r = await appel("GET", alix);
cas("Alix les lit avec sa clé", r.status === 200 && r.corps.reglages.modele === "claude-opus-5-5");
cas("mais ne les change pas", (await appel("PUT", alix, { reactions: true })).status === 403);
cas("un courtier ne les voit pas", (await appel("GET", lea)).status === 403);
cas("une valeur hors des choix est refusée", (await appel("PUT", greg, { voix_vitesse: 3 })).status === 400);
cas("un réglage inconnu est refusé", (await appel("PUT", greg, { couleur: "bleu" })).status === 400);
r = await appel("PUT", greg, { appels: false, appels_qui: "tous", appels_duree: 5 });
cas("les appels se règlent : acceptés ou non, qui, la durée", r.status === 200 && r.corps.reglages.appels === false
  && r.corps.reglages.appels_qui === "tous" && r.corps.reglages.appels_duree === 5);
cas("une durée au-delà de dix minutes ou un public d'appel hors des choix est refusé", (await appel("PUT", greg, { appels_duree: 15 })).status === 400
  && (await appel("PUT", greg, { appels_qui: "personne" })).status === 400);
r = await appel("PUT", greg, { modele: null });
cas("null efface : Alix reprend sa version", r.status === 200 && !("modele" in r.corps.reglages) && r.corps.reglages.voix_vitesse === 0.9);
r = await appel("PUT", greg, { accueil: "Bonjour, je suis Alix.\n\nSouhaitez-vous acheter ?" });
cas("l'accueil se traduit, paragraphe par paragraphe", r.status === 200 && r.corps.reglages.accueil.fr === "Bonjour, je suis Alix.\n\nSouhaitez-vous acheter ?"
  && r.corps.reglages.accueil.en === "EN: Bonjour, je suis Alix.\n\nEN: Souhaitez-vous acheter ?");
cas("un accueil trop court ou trop long est refusé", (await appel("PUT", greg, { accueil: "Salut" })).status === 400
  && (await appel("PUT", greg, { accueil: "Bonjour. ".repeat(200) })).status === 400);
gemini.panne = true;
cas("traduction en panne : l'accueil ne change pas", (await appel("PUT", greg, { accueil: "Autre accueil." })).status === 400
  && (await appel("GET", greg)).corps.reglages.accueil.fr.startsWith("Bonjour"));

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
