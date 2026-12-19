// Alix en panneau, lot 5, tâche 5 : les traces de Contacts (gestion/alix-traces.mjs). Les gestes de « À traiter » les
// écrivent dans alix_traces ; GET /api/gestion/alix/traces?cible=<recherche> les rend au panneau, qui les pose dans la
// fiche du client. La garde « le compte de Greg ne voit rien » est aussi dans tests/gestion-alix-panneau.test.mjs.
//
// Données d'essai seulement : comptes en .test, ids de recherche fabriqués ici.
//
// Usage : node tests/gestion-alix-traces.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const { CLE_COMPTES } = await import(pathToFileURL(path.join(SITE, "gestion", "alix-panneau.mjs")));
const { gestion, signer, fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { alixRoute } = await import(pathToFileURL(path.join(SITE, "gestion", "alix.mjs")));
const { ecrireTrace, tracesDe } = await import(pathToFileURL(path.join(SITE, "gestion", "alix-traces.mjs")));
const { lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));
const { fauxD1, fauxGithub, fauxR2 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

let reussis = 0;
const echecs = [];
function cas(nom, ok, detail = "") {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}${ok || !detail ? "" : ` (${detail})`}`);
}

// ── L'environnement ─────────────────────────────────────────────

const SECRET = "s".repeat(40);
const GREG = "gregory-lyonnet";
const JULIEN = "julien-essai";
const MARIE = "marie-essai";
const hash = await fabriquerHash("mot-de-passe-de-test");
const COMPTES = [
  { courtier: GREG, email: "greg@essai.test", role: "admin", hash },
  { courtier: JULIEN, email: "julien@essai.test", role: "admin", hash },
  { courtier: MARIE, email: "marie@essai.test", role: "admin", hash },
];
const R2 = fauxR2();
const db = await fauxD1();
fauxGithub(RACINE);
const MODULES = lireClient("fourseasons").modules;
const MODULES_ETEINTS = MODULES.filter((m) => m !== "alix-panneau");
const envDe = () => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: SECRET, GESTION_GITHUB_TOKEN: "jeton", PHOTOS: R2, RECHERCHES: db,
  ASSETS: { fetch: async () => new Response("absent", { status: 404 }) },
});
await R2.put(CLE_COMPTES, JSON.stringify({ comptes: [JULIEN, MARIE] }));
const cookie = async (courtier) => `mp_gestion=${await signer({ c: courtier, exp: Math.floor(Date.now() / 1000) + 600 }, SECRET)}`;

async function appel(chemin, { courtier = JULIEN, modules = MODULES } = {}) {
  const r = await gestion(new Request("https://gestion.essai.test" + chemin, {
    headers: { Cookie: await cookie(courtier), Origin: "https://gestion.essai.test" },
  }), envDe(), { modules });
  const texte = await r.text();
  let lu = null;
  try { lu = JSON.parse(texte); } catch {}
  return { status: r.status, json: lu, corps: texte, cookie: r.headers.has("Set-Cookie"), entetes: r.headers };
}
const CIBLE = "r0123456789";
const AUTRE = "rabcdef0123";

// ── Les traces de Contacts ──────────────────────────────────────

console.log("Les traces de Contacts");
{
  const vide = await appel(`/api/gestion/alix/traces?cible=${CIBLE}`);
  cas("sans trace : 200 {traces: []}, no-store", vide.status === 200 && JSON.stringify(vide.json) === '{"traces":[]}'
    && vide.entetes.get("cache-control") === "no-store", vide.corps);

  const env = envDe();
  const ecrites = [
    await ecrireTrace(env, JULIEN, CIBLE, "relance", "Relancé le 18.12."),
    await ecrireTrace(env, JULIEN, CIBLE, "report", "Relance reportée au 20.12."),
    await ecrireTrace(env, JULIEN, AUTRE, "relance", "Relancé le 17.12."),
    await ecrireTrace(env, MARIE, CIBLE, "relance", "Relancé le 16.12."),
  ];
  const r = await appel(`/api/gestion/alix/traces?cible=${CIBLE}`);
  const t = r.json?.traces || [];
  cas("traces_de_contacts : celles de ce compte sur cette recherche, la plus récente d'abord, {genre, texte, quand}", ecrites.every(Boolean) && r.status === 200
    && t.map((x) => x.texte).join(" | ") === "Relance reportée au 20.12. | Relancé le 18.12." && t[0].genre === "report"
    && t.every((x) => Object.keys(x).sort().join() === "genre,quand,texte" && typeof x.quand === "number"), r.corps);
  const marie = await appel(`/api/gestion/alix/traces?cible=${CIBLE}`, { courtier: MARIE });
  cas("…un autre compte de la liste ne lit que les siennes", marie.json?.traces?.map((x) => x.texte).join() === "Relancé le 16.12.", marie.corps);

  for (let i = 0; i < 25; i++) await ecrireTrace(env, JULIEN, AUTRE, "relance", `Relancé le ${String(i + 1).padStart(2, "0")}.11.`);
  cas("…les 20 plus récentes au plus", (await tracesDe(env, JULIEN, AUTRE)).length === 20);

  const horsForme = await appel("/api/gestion/alix/traces?cible=../x");
  const sansCible = await appel("/api/gestion/alix/traces");
  cas("…une cible hors de la forme d'une recherche : 400", horsForme.status === 400 && sansCible.status === 400);

  const erreurs = [];
  const avant = console.error;
  console.error = (...x) => erreurs.push(x.join(" "));
  const refusees = [await ecrireTrace(env, JULIEN, "pas-une-recherche", "relance", "x"), await ecrireTrace(env, JULIEN, CIBLE, "autre", "x"),
    await ecrireTrace({}, JULIEN, CIBLE, "relance", "x")];
  console.error = avant;
  cas("…ecrireTrace ne lève pas : cible ou genre hors forme, base absente : faux, noté en console.error", refusees.every((x) => x === false) && erreurs.length === 3,
    erreurs.join(" | "));
}

// ── La garde ────────────────────────────────────────────────────

console.log("\nLa garde");
{
  const greg = await appel(`/api/gestion/alix/traces?cible=${CIBLE}`, { courtier: GREG });
  const eteint = await appel(`/api/gestion/alix/traces?cible=${CIBLE}`, { courtier: GREG, modules: MODULES_ETEINTS });
  cas("hors_liste_404 : le compte de Greg, hors liste : 404 « Introuvable. », sans Set-Cookie, comme module éteint", greg.status === 404
    && greg.json?.erreur === "Introuvable." && !greg.cookie && greg.corps === eteint.corps && greg.status === eteint.status, greg.corps);
  const julienEteint = await appel(`/api/gestion/alix/traces?cible=${CIBLE}`, { modules: MODULES_ETEINTS });
  cas("…module éteint, même pour un compte de la liste : 404", julienEteint.status === 404);

  const req = (m = "GET") => new Request(`https://gestion.essai.test/api/gestion/alix/traces?cible=${CIBLE}`, { method: m });
  const env = envDe();
  const parAlix = await alixRoute(req(), env, "/alix/traces", { courtier: JULIEN, role: "admin", via: "alix" });
  const courtier = await alixRoute(req(), env, "/alix/traces", { courtier: "lea-essai", role: "courtier" });
  cas("alix_403 : Alix elle-même et un courtier : 403", parAlix.status === 403 && courtier.status === 403
    && (await parAlix.json()).erreur === "Réservé à l'administrateur de l'agence.");
  const poste = await alixRoute(req("POST"), env, "/alix/traces", { courtier: JULIEN, role: "admin" });
  cas("…POST : 404", poste.status === 404);
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
