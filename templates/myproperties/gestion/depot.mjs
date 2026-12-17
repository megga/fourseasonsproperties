// La donnée du site dans le dépôt GitHub : lecture et écriture.
//
// Importé par gestion/serveur.mjs, jamais servi.
//
// POURQUOI L'API « GIT DATA ». config/myproperties-objets.json pèse plus d'un
// mégaoctet depuis l'arrivée des biens de Marbella et de Dubaï : au-delà,
// l'API « contents » de GitHub ne rend plus le contenu d'un fichier (champ
// vide, encodage « none »). On lit donc le fichier par son blob, qui va
// jusqu'à 100 Mo. Et une même action touche parfois deux fichiers — une photo
// ajoutée s'inscrit dans l'annonce ET dans la liste des fichiers stockés dans
// R2 — : on les écrit dans un seul commit, qui passe ou ne passe pas.
//
// LA CONCURRENCE. Le commit part du dernier commit lu, et la branche n'avance
// que si personne ne l'a déplacée entre-temps (mise à jour sans « force »).
// Le déploiement recommite les pages régénérées après chaque enregistrement :
// la branche bouge donc souvent sans que la donnée change. On relit alors et
// on rejoue la modification, trois fois au plus.
//
// D1 (ANNONCES_SOURCE=d1, base liée sous ANNONCES). Les mêmes fonctions lisent
// et écrivent alors la base, ligne par ligne (gestion/annonces-d1.mjs) : même
// boucle de trois essais, même 409, mêmes messages. Le sha de la donnée y vaut
// « d<version> », la version de toute la base. Un `attendu` dépassé n'y refuse
// pas tout : seulement quand une annonce que l'écriture touche a changé après
// lui (aChangeDepuis) ; sinon `modifier` se rejoue sur l'état neuf. Deux
// courtiers sur deux annonces différentes enregistrent donc tous les deux.
// Pendant la transition, ANNONCES_EXPORT_GIT=1 fait suivre chaque écriture
// d'un commit de l'état complet (exporterVersGit), pour que les sites
// statiques se reconstruisent encore et que revenir à Git ne perde rien.

import { lireD1, ecrireD1, aChangeDepuis, versionDuJeton } from "./annonces-d1.mjs";
import { CLIENT } from "../site.mjs";

export const CHEMIN_DONNEES = "config/myproperties-objets.json";
export const CHEMIN_R2 = "config/myproperties-photos-r2.txt";
const ESSAIS = 3;
export const CHANGEE = "L'annonce a changé entre-temps. Rechargez la page.";

/** Les fichiers de config/ que la gestion lit par `lire` : ceux que D1 tient, que l'import charge et que l'export commite. */
export const CHEMINS_D1 = [
  CHEMIN_DONNEES,
  CHEMIN_R2,
  "config/myproperties-chassis.json",
  "config/myproperties-pages.json",
  "config/myproperties-articles.json",
];

/** Les sites du client et leurs localités (site.mjs, depuis clients/<client>/client.json) ; celui dont les localités
 *  valent null prend tout le reste. */
export const SITES = CLIENT.sites.map(({ cle, localites }) => ({ cle, localites }));

/** Lit des fichiers de config/ tels qu'ils sont au dernier commit de la branche. */
export async function lire(config, github, chemins = [CHEMIN_DONNEES]) {
  if (config.source === "d1") return lireD1(config.db, chemins);
  const ref = await github(config, "GET", `git/ref/heads/${encodeURIComponent(config.branche)}`);
  if (!ref.ok) throw new Error(`Branche ${config.branche} illisible (${ref.status})`);
  const tete = ref.corps.object.sha;

  const dossier = await github(config, "GET", `contents/config?ref=${tete}`);
  if (!dossier.ok || !Array.isArray(dossier.corps)) throw new Error(`Dossier config/ illisible (${dossier.status})`);
  const parNom = Object.fromEntries(dossier.corps.map((f) => [f.path, f.sha]));

  const shas = {};
  const textes = {};
  for (const chemin of chemins) {
    const sha = parNom[chemin];
    if (!sha) throw new Error(`${chemin} absent du dépôt`);
    const blob = await github(config, "GET", `git/blobs/${sha}`);
    if (!blob.ok) throw new Error(`Lecture de ${chemin} impossible (${blob.status})`);
    shas[chemin] = sha;
    textes[chemin] = debase64(blob.corps.content);
  }
  return { tete, shas, textes };
}

/** Écrit des fichiers en un commit sur la branche, à partir du commit `tete`.
 *  Rend {ok, conflit, shas} : conflit quand la branche a bougé entre-temps. */
async function ecrire(config, github, { tete, fichiers, message, auteur }) {
  const commit = await github(config, "GET", `git/commits/${tete}`);
  if (!commit.ok) return { ok: false };

  const shas = {};
  const arbre = [];
  for (const [chemin, texte] of Object.entries(fichiers)) {
    const blob = await github(config, "POST", "git/blobs", { content: base64(texte), encoding: "base64" });
    if (!blob.ok) return { ok: false };
    shas[chemin] = blob.corps.sha;
    arbre.push({ path: chemin, mode: "100644", type: "blob", sha: blob.corps.sha });
  }
  const tree = await github(config, "POST", "git/trees", { base_tree: commit.corps.tree.sha, tree: arbre });
  if (!tree.ok) return { ok: false };
  const nouveau = await github(config, "POST", "git/commits", {
    message, tree: tree.corps.sha, parents: [tete], author: auteur,
  });
  if (!nouveau.ok) return { ok: false };
  const maj = await github(config, "PATCH", `git/refs/heads/${encodeURIComponent(config.branche)}`, {
    sha: nouveau.corps.sha, force: false,
  });
  // 422 : la branche n'est plus un ancêtre du nouveau commit, quelqu'un a écrit entre-temps.
  if (maj.status === 422 || maj.status === 409) return { ok: false, conflit: true };
  return { ok: maj.ok, shas };
}

/**
 * Lit, modifie et réécrit la donnée, en rejouant si la branche a bougé.
 *
 *   fichiers  les chemins à lire (la donnée d'abord)
 *   attendu   le sha de la donnée sur lequel l'utilisateur a travaillé : si
 *             la donnée a changé depuis, rien n'est écrit (409). En D1, seules
 *             comptent les annonces que l'écriture touche (voir plus haut)
 *   modifier  (textes) => {fichiers: {chemin: texte}, message, ...résultat}
 *             ou {statut, erreur} pour refuser
 *
 * Rend {statut, erreur} en cas d'échec, sinon le résultat de `modifier` et
 * le nouveau sha de la donnée.
 */
export async function modifierDepot(config, github, { fichiers = [CHEMIN_DONNEES], attendu, modifier }) {
  for (let essai = 0; essai < ESSAIS; essai++) {
    const etat = await lire(config, github, fichiers);
    // En D1, un jeton dépassé se juge après `modifier`, sur les annonces touchées ; illisible, il est refusé.
    const depuis = attendu && etat.shas[CHEMIN_DONNEES] !== attendu
      ? (config.source === "d1" ? versionDuJeton(attendu) : null)
      : undefined;
    if (depuis === null) return { statut: 409, erreur: CHANGEE };
    const r = await modifier(etat.textes);
    if (r.erreur) return { statut: r.statut || 400, erreur: r.erreur };
    if (depuis !== undefined && changeeDepuis(etat, r, depuis, config.sites)) return { statut: 409, erreur: CHANGEE };
    const e = config.source === "d1"
      ? await ecrireDansD1(config, etat, r)
      : await ecrire(config, github, { tete: etat.tete, fichiers: r.fichiers, message: r.message, auteur: r.auteur });
    if (e.ok) {
      // L'export, seulement si la base a avancé. Il part après la réponse quand l'appelant
      // le permet (`attendre`) ; sinon (le cadenas du site) il est attendu ici, pour que le
      // Worker ne le coupe pas. L'écriture D1 est faite, qu'il réussisse ou non.
      if (config.source === "d1" && config.exportGit && e.ecrit) {
        const exporter = exporterVersGit(config, github);
        if (config.attendre) config.attendre(exporter);
        else await exporter;
      }
      const { fichiers: _f, message: _m, auteur: _a, ...resultat } = r;
      return { statut: 200, ...resultat, sha: e.shas[CHEMIN_DONNEES] || etat.shas[CHEMIN_DONNEES] };
    }
    if (!e.conflit) return { statut: 502, erreur: "L'enregistrement a échoué." };
  }
  return { statut: 409, erreur: "Le site est en cours de mise à jour. Réessayez dans une minute." };
}

// Une comparaison qui échoue (un texte illisible) compte comme un changement : 409, jamais une écriture sur un état
// qu'on n'a pas pu juger.
function changeeDepuis(etat, r, depuis, sites) {
  try {
    return aChangeDepuis(etat, r.fichiers, depuis, sites);
  } catch {
    return true;
  }
}

/**
 * Une écriture D1 rend {ok, conflit, shas} comme `ecrire`, et `ecrit` quand la base a avancé
 * (un sha a changé) ; une panne de la base devient un échec, pas une exception.
 */
async function ecrireDansD1(config, etat, r) {
  try {
    const e = await ecrireD1(config.db, { etat, fichiers: r.fichiers, message: r.message, auteur: r.auteur, sites: config.sites, quand: Date.now() });
    return e.ok ? { ...e, ecrit: Object.keys(r.fichiers).some((c) => e.shas[c] !== etat.shas[c]) } : e;
  } catch (e) {
    console.error("Écriture D1 impossible :", e?.message ?? e);
    return { ok: false };
  }
}

// ---- La trace de la transition, dans la table `etat` de la base ----
//
//   export:shas     JSON {chemin: sha du blob Git}, un par chemin de CHEMINS_D1 : l'état de
//                   Git que la base connaît. Rangé à l'import (les shas que rend `lire` en git)
//                   et après chaque export réussi (ceux que rend `ecrire`). L'export refuse
//                   d'écraser un fichier dont le sha a changé dans Git depuis.
//   export:version  la version de la base portée par le dernier export réussi.
//   export:echec    JSON {version, raison, chemin?} du dernier export échoué ; un export réussi
//                   l'efface. raison : « conflit » (la branche a bougé à chaque essai),
//                   « github » (une réponse en erreur), « fichier-change » (chemin : le fichier
//                   changé dans Git), « sans-import » (aucun export:shas), « erreur » (une exception).
export const ETAT_SHAS = "export:shas";
export const ETAT_VERSION = "export:version";
export const ETAT_ECHEC = "export:echec";

const poserEtat = (db, cle, valeur) => db.prepare("INSERT OR REPLACE INTO etat (cle, valeur) VALUES (?, ?)").bind(cle, valeur);

/** Range dans la base les shas Git d'un import. */
export async function noterImport(db, shas) {
  await db.batch([poserEtat(db, ETAT_SHAS, JSON.stringify(shas))]);
}

async function lireEtat(db, cle) {
  return (await db.prepare("SELECT valeur FROM etat WHERE cle = ?").bind(cle).first())?.valeur ?? null;
}

/**
 * Commite dans Git l'état complet de D1 (les fichiers de CHEMINS_D1), message
 * « Export D1 (version <n>) ». Rend {ok}. Ne lève jamais : il part après la réponse.
 * En source git, il ne fait rien et rend {ok: false}.
 *
 * La tête de la branche se lit AVANT la base. Deux exports qui se croisent ne
 * peuvent donc pas finir sur l'état le plus ancien : celui qui a lu la base
 * plus tôt a lu une tête plus ancienne, et son commit est refusé (422) dès que
 * l'autre est passé. Il relit alors la tête, puis la base, trois fois au plus.
 *
 * Avant d'écrire, les shas des fichiers à la tête sont comparés à export:shas : un
 * fichier changé dans Git depuis l'import ou le dernier export n'est jamais écrasé.
 * Un écart pendant que la branche bouge (un autre export vient de passer) compte comme
 * un conflit et se rejoue ; un écart sur une tête qui ne bouge pas est un refus.
 */
export async function exporterVersGit(config, github) {
  // Hors de D1, la base n'est pas la référence : l'exporter effacerait de Git ce qui y a été enregistré depuis.
  if (config.source !== "d1") return { ok: false };
  const db = config.db;
  const branche = () => github(config, "GET", `git/ref/heads/${encodeURIComponent(config.branche)}`);
  let version = "?";
  let echec = { raison: "erreur" };
  let cause = "";
  try {
    for (let essai = 0; essai < ESSAIS; essai++) {
      const ref = await branche();
      if (!ref.ok) { echec = { raison: "github" }; break; }
      const teteGit = ref.corps.object.sha;
      const dossier = await github(config, "GET", `contents/config?ref=${teteGit}`);
      if (!dossier.ok || !Array.isArray(dossier.corps)) { echec = { raison: "github" }; break; }
      const aLaTete = Object.fromEntries(dossier.corps.map((f) => [f.path, f.sha]));
      const { tete, textes } = await lireD1(db, CHEMINS_D1);
      version = tete.slice(1);
      const ranges = JSON.parse((await lireEtat(db, ETAT_SHAS)) ?? "null");
      if (!ranges) { echec = { raison: "sans-import" }; break; }
      const change = CHEMINS_D1.find((c) => aLaTete[c] !== ranges[c]);
      if (change) {
        const encore = await branche();
        if (encore.ok && encore.corps.object.sha !== teteGit) { echec = { raison: "conflit" }; continue; }
        echec = { raison: "fichier-change", chemin: change };
        break;
      }
      const e = await ecrire(config, github, { tete: teteGit, fichiers: textes, message: `Export D1 (version ${version})` });
      if (e.ok) {
        await db.batch([poserEtat(db, ETAT_SHAS, JSON.stringify(e.shas)), poserEtat(db, ETAT_VERSION, version), db.prepare("DELETE FROM etat WHERE cle = ?").bind(ETAT_ECHEC)]);
        return { ok: true };
      }
      echec = { raison: e.conflit ? "conflit" : "github" };
      if (!e.conflit) break;
    }
  } catch (e) {
    echec = { raison: "erreur" };
    cause = ` : ${e?.message ?? e}`;
  }
  console.error(`Export D1 vers Git échoué (version ${version}, ${echec.raison}${echec.chemin ? `, ${echec.chemin}` : ""})${cause}`);
  try {
    await db.batch([poserEtat(db, ETAT_ECHEC, JSON.stringify({ version, ...echec }))]);
  } catch {}
  return { ok: false };
}

/** La donnée réécrite dans sa mise en forme d'origine. */
export const versJson = (donnees) => JSON.stringify(donnees, null, 2) + "\n";

function base64(texteUtf8) {
  const octets = new TextEncoder().encode(texteUtf8);
  let s = "";
  for (let i = 0; i < octets.length; i += 0x8000) s += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(s);
}

function debase64(b) {
  return new TextDecoder().decode(Uint8Array.from(atob(String(b).replace(/\s/g, "")), (c) => c.charCodeAt(0)));
}
