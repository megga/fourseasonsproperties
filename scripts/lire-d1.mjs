// Le reste de la donnée des annonces d'un client (courtiers, facettes, et toute clé hors des annonces), lu dans sa
// base D1 <préfixe>-annonces, document « objets:reste » (RESTE de gestion/annonces-d1.mjs). Pour les outils qui
// lisaient config/myproperties-objets.json : gestion-compte.mjs et alix-flow-annonce.mjs.
//
// Une seule requête, un SELECT, par « wrangler d1 execute --remote » : wrangler d'alix/node_modules (sa version
// est figée par alix/package-lock.json), sinon celui du PATH, connecté au compte (wrangler login ou
// CLOUDFLARE_API_TOKEN). Rien n'est écrit.
// Les annonces et les biens masqués n'y sont pas : leurs clés valent null.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { lireClient, nomsDesRessources } from "./site-config.mjs";
import { RESTE } from "../templates/myproperties/gestion/annonces-d1.mjs";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const WRANGLER_ALIX = path.join(RACINE, "alix", "node_modules", ".bin", "wrangler");

/** wrangler avec ces arguments, sa sortie standard en texte. */
function wrangler(args) {
  const commande = fs.existsSync(WRANGLER_ALIX) ? WRANGLER_ALIX : "wrangler";
  return execFileSync(commande, args, { encoding: "utf8", cwd: RACINE, stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024 });
}

/**
 * Le reste de la donnée du client, en objet. `executer` remplace wrangler dans les tests : il reçoit les arguments
 * et rend ce que « wrangler d1 execute --json » écrit.
 */
export function lireReste(cleClient = "fourseasons", { executer = wrangler } = {}) {
  const base = nomsDesRessources(lireClient(cleClient)).annonces;
  const sortie = executer(["d1", "execute", base, "--remote", "--json", "--command", `SELECT texte FROM documents WHERE chemin = '${RESTE}'`]);
  let lignes;
  try {
    lignes = JSON.parse(sortie)[0]?.results;
  } catch {
    throw new Error(`${base} : réponse illisible de wrangler`);
  }
  if (!lignes?.length) throw new Error(`${base} : pas de document ${RESTE}`);
  try {
    return JSON.parse(lignes[0].texte);
  } catch {
    throw new Error(`${base} : le document ${RESTE} n'est pas du JSON`);
  }
}
