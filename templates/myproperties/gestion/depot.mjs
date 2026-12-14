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

export const CHEMIN_DONNEES = "config/myproperties-objets.json";
export const CHEMIN_R2 = "config/myproperties-photos-r2.txt";
const ESSAIS = 3;

// LA MÉMOIRE. Un blob ne change jamais : son sha est celui de son contenu. Son texte, une fois lu, est gardé dans
// l'isolat et ne se télécharge plus ; la tête de la branche et le dossier config/ se demandent à chaque lecture, pour
// savoir quel blob lire. Le PDF d'une annonce téléchargeait le fichier des annonces (2,7 Mo) trois fois de suite, 3 à
// 5 s chacune (mesure du 14.12.2026).
const MEMOIRE_BLOBS = 6;
const blobs = new Map(); // sha du blob → texte

function garder(memoire, cle, valeur, max) {
  memoire.delete(cle);
  memoire.set(cle, valeur);
  while (memoire.size > max) memoire.delete(memoire.keys().next().value);
  return valeur;
}

/** Lit des fichiers de config/ tels qu'ils sont au dernier commit de la branche. */
export async function lire(config, github, chemins = [CHEMIN_DONNEES]) {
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
    let texte = blobs.get(sha);
    if (texte === undefined) {
      const blob = await github(config, "GET", `git/blobs/${sha}`);
      if (!blob.ok) throw new Error(`Lecture de ${chemin} impossible (${blob.status})`);
      texte = debase64(blob.corps.content);
    }
    shas[chemin] = sha;
    textes[chemin] = garder(blobs, sha, texte, MEMOIRE_BLOBS);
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
 *             la donnée a changé depuis, rien n'est écrit (409)
 *   modifier  (textes) => {fichiers: {chemin: texte}, message, ...résultat}
 *             ou {statut, erreur} pour refuser
 *
 * Rend {statut, erreur} en cas d'échec, sinon le résultat de `modifier` et
 * le nouveau sha de la donnée.
 */
export async function modifierDepot(config, github, { fichiers = [CHEMIN_DONNEES], attendu, modifier }) {
  for (let essai = 0; essai < ESSAIS; essai++) {
    const etat = await lire(config, github, fichiers);
    if (attendu && etat.shas[CHEMIN_DONNEES] !== attendu) {
      return { statut: 409, erreur: "L'annonce a changé entre-temps. Rechargez la page." };
    }
    const r = await modifier(etat.textes);
    if (r.erreur) return { statut: r.statut || 400, erreur: r.erreur };
    const e = await ecrire(config, github, { tete: etat.tete, fichiers: r.fichiers, message: r.message, auteur: r.auteur });
    if (e.ok) {
      const { fichiers: _f, message: _m, auteur: _a, ...resultat } = r;
      return { statut: 200, ...resultat, sha: e.shas[CHEMIN_DONNEES] || etat.shas[CHEMIN_DONNEES] };
    }
    if (!e.conflit) return { statut: 502, erreur: "L'enregistrement a échoué." };
  }
  return { statut: 409, erreur: "Le site est en cours de mise à jour. Réessayez dans une minute." };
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
