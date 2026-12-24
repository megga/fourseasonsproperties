// La dictée en direct dans la gestion (étape 6 de l'espace Notes, 14.12.2026) : la gestion ouvre une session de dictée
// et fait remettre au propre un texte dicté, par le socle MEGGA (gestion/socle.mjs), avec la clé du site. Aucune clé
// de transcription ni de modèle n'arrive ici : le socle les garde, et rend un jeton à usage unique.
//
//   POST /api/gestion/dictee         → {jeton, adresse, mots, duree}   au socle : POST /site/<client>/dictee {mots}
//   POST /api/gestion/dictee/propre  {texte} → {texte}                 au socle : POST /site/<client>/dictee/propre
//                                                                      {texte, mots}
//
// Une session de la gestion ouverte, jamais Alix (403). 503 si le socle n'est pas réglé ; 502 s'il ne répond pas, refuse
// ou rend une réponse d'une autre forme (une adresse hors du service de transcription comprise) ; 429 avec le même
// Retry-After quand le socle borne le compte. Le corps de POST /dictee est ignoré : la page ne choisit ni les mots ni
// la durée. Le texte à remettre au propre : 10 000 caractères et 15 000 octets UTF-8 au plus, sinon 400 sans appeler le
// socle ; la porte coupe un corps à 64 Kio, les derniers mots-clés cèdent la place au texte. L'adresse du compte part
// dans l'en-tête X-Gestion-Compte, pour la borne par compte du socle, jamais dans l'URL. Le journal ne garde que le
// statut : ni jeton, ni adresse, ni texte, ni mots, ni le corps d'une réponse du socle. Rien n'est gardé, tout part en
// no-store.
//
// Les mots-clés, faits ici, qui a les données : les noms des clients du courtier connecté (ses recherches, base D1 des
// recherches), puis les communes de ses biens (la donnée du dépôt), puis celles de ses recherches. Un admin aussi :
// jamais ceux d'un autre courtier. Doublons retirés, 100 au plus, 1 000 caractères en tout, 50 caractères et 5 mots par
// terme, sans <>{}[]\` : les bornes du temps réel, que le socle applique aussi. Ils aident la transcription, ils ne la
// conditionnent pas : une base ou un dépôt illisible donne moins de mots, jamais une erreur.
//
// Ce que coûte un appel : une lecture D1 (les recherches du courtier) ; le dépôt (trois appels à GitHub, dont la donnée
// de plus d'un mégaoctet) une fois par isolat et par 10 minutes, les communes des biens étant gardées en mémoire le temps
// de la dictée et de sa remise au propre. Les mots-clés attendent 3 s au plus : au-delà, ceux déjà lus. À l'ouverture d'une
// dictée, ils se lisent pendant que le socle prend le jeton, sans lui être envoyés (il ne ferait que les rendre) : le jeton
// obtenu, ils ont encore 300 ms.

import { CHEMIN_DONNEES, lire } from "./depot.mjs";
import { json } from "./serveur.mjs";
import { socle } from "./socle.mjs";
import { plat } from "./vitrine.mjs";

export const MAX_TEXTE = 10000;
export const MAX_OCTETS = 15000;
// L'adresse de la session de dictée : le service de transcription, en Europe ou ailleurs, rien d'autre.
const ADRESSE = /^wss:\/\/api(\.eu\.residency)?\.elevenlabs\.io\/v1\/speech-to-text\/realtime\?/;
export const MAX_MOTS = 100;
export const MAX_CARACTERES_MOTS = 1000;
const MAX_TERME = 50;
const MAX_MOTS_TERME = 5;
const DUREE_BIENS = 10 * 60 * 1000;
const DELAI_MOTS = 3000;
const SURSIS_MOTS = 300;
const POIDS_PORTE = 64 * 1024 - 256; // la porte coupe un corps à 64 Kio
const POIDS_CORPS = 64 * 1024; // 10 000 caractères, même tous sur 4 octets et échappés, y tiennent

export const relevantDeLaDictee = (route) => route === "/dictee" || route === "/dictee/propre";

// Les textes visibles, provisoires : Julien les écrit.
const ERREURS = {
  alix: "La dictée se fait depuis la gestion.",
  socle: "La dictée n'est pas encore reliée à la gestion (réglage de MEGGA).",
  panne: "La dictée ne répond pas. Réessayez dans un instant.",
  illisible: "Requête illisible.",
  vide: "Le texte est vide.",
  long: "Le texte dépasse 10 000 caractères.",
  attente: "Trop de dictées en peu de temps. Réessayez dans un instant.",
};

export async function dicteeRoute(request, env, route, config, session, github, appeler = fetch, attendre = () => {}) {
  if (request.method !== "POST") return json({ erreur: "Introuvable." }, 404);
  if (session.via === "alix") return json({ erreur: ERREURS.alix }, 403);
  const s = socle(env);
  if (!s) return json({ erreur: ERREURS.socle }, 503);
  const compte = String(config.comptes.find((c) => c.courtier === session.courtier)?.email || "");

  if (route === "/dictee") {
    let jetonPris;
    const limite = new Promise((ok) => { jetonPris = () => setTimeout(ok, SURSIS_MOTS); });
    const [j, mots] = await Promise.all([
      versLeSocle(appeler, s, compte, "dictee", { mots: [] }, 15_000).finally(() => jetonPris()),
      motsCles(env, config, session, github, { limite, attendre }),
    ]);
    if (j.erreur) return j.erreur;
    const session_ = sessionDeDictee(j.corps);
    if (!session_) return refuse("réponse d'une autre forme");
    return json({ ...session_, mots });
  }

  // /dictee/propre : le texte vérifié avant tout appel.
  const lu = await corpsJson(request);
  if (!lu || typeof lu.texte !== "string") return json({ erreur: ERREURS.illisible }, 400);
  const texte = lu.texte.trim();
  if (!texte) return json({ erreur: ERREURS.vide }, 400);
  if ([...texte].length > MAX_TEXTE || new TextEncoder().encode(texte).length > MAX_OCTETS) return json({ erreur: ERREURS.long }, 400);
  const mots = await motsCles(env, config, session, github);
  // Le corps entier sous la coupe de la porte (64 Kio) : les derniers mots-clés cèdent la place au texte.
  while (mots.length && new TextEncoder().encode(JSON.stringify({ texte, mots })).length > POIDS_PORTE) mots.pop();
  const j = await versLeSocle(appeler, s, compte, "dictee/propre", { texte, mots }, 90_000);
  if (j.erreur) return j.erreur;
  const rendu = j.corps.texte;
  if (typeof rendu !== "string" || !rendu.trim() || [...rendu].length > 2 * MAX_TEXTE) return refuse("réponse d'une autre forme");
  return json({ texte: rendu });
}

function refuse(raison) {
  console.error("dictée :", raison);
  return json({ erreur: ERREURS.panne }, 502);
}

async function corpsJson(request) {
  if (Number(request.headers.get("content-length") || 0) > POIDS_CORPS) return null;
  // Lu par morceaux, arrêté à la borne : un corps sans Content-Length n'est pas lu en entier.
  const decodeur = new TextDecoder();
  let brut = "", taille = 0;
  try {
    const lecteur = request.body?.getReader();
    for (let m; lecteur && !(m = await lecteur.read()).done;) {
      taille += m.value.byteLength;
      if (taille > POIDS_CORPS) { lecteur.cancel().catch(() => {}); return null; }
      brut += decodeur.decode(m.value, { stream: true });
    }
    brut += decodeur.decode();
  } catch {
    return null;
  }
  try {
    const o = JSON.parse(brut);
    return o && typeof o === "object" && !Array.isArray(o) ? o : null;
  } catch {
    return null;
  }
}

/** L'appel au socle : {corps} lu, ou {erreur} (la réponse à rendre à la page). Le journal ne garde que le statut, et
 *  rien du corps d'une réponse du socle ne va à la page. */
async function versLeSocle(appeler, { base, cle, client }, compte, chemin, corps, delai) {
  let r;
  try {
    r = await appeler(`${base}/site/${client}/${chemin}`, {
      method: "POST",
      headers: { authorization: `Bearer ${cle}`, "content-type": "application/json", "x-gestion-compte": compte },
      body: JSON.stringify(corps),
      redirect: "manual", // la clé ne suit jamais une redirection
      signal: AbortSignal.timeout(delai),
    });
  } catch {
    console.error("dictée : socle injoignable", chemin);
    return { erreur: json({ erreur: ERREURS.panne }, 502) };
  }
  if (r.status === 429) {
    // Le délai du socle, repris s'il est un nombre de secondes ; sinon une minute.
    const apres = /^\d{1,5}$/.test(r.headers.get("retry-after") || "") ? r.headers.get("retry-after") : "60";
    const reponse = json({ erreur: ERREURS.attente }, 429);
    reponse.headers.set("Retry-After", apres);
    return { erreur: reponse };
  }
  if (r.status !== 200) {
    console.error("dictée : le socle répond", r.status, chemin);
    return { erreur: json({ erreur: ERREURS.panne }, 502) };
  }
  const j = await r.json().catch(() => null);
  if (!j || typeof j !== "object" || Array.isArray(j)) {
    console.error("dictée : réponse illisible", chemin);
    return { erreur: json({ erreur: ERREURS.panne }, 502) };
  }
  return { corps: j };
}

/** La session de dictée rendue par le socle, vérifiée : un jeton, l'adresse du service de transcription qui le porte,
 *  la durée, les mots retenus. Sinon null. */
function sessionDeDictee(j) {
  const { jeton, adresse, mots, duree } = j;
  if (typeof jeton !== "string" || !jeton || jeton.length > 4096) return null;
  if (typeof adresse !== "string" || adresse.length > 8192 || !ADRESSE.test(adresse)) return null;
  let u;
  try { u = new URL(adresse); } catch { return null; }
  if (u.protocol !== "wss:" || u.username || u.password || u.searchParams.get("token") !== jeton) return null;
  if (!Number.isInteger(duree) || duree <= 0 || duree > 3600) return null;
  if (!Array.isArray(mots) || mots.length > MAX_MOTS || mots.some((m) => typeof m !== "string" || [...m].length > MAX_TERME)) return null;
  return { jeton, adresse, mots, duree };
}

// ─── Les mots-clés ──────────────────────────────────────────────

/** Un terme aux bornes du temps réel, ou "" s'il n'y tient pas. */
export function terme(t) {
  const propre = String(t ?? "").normalize("NFC").replace(/[<>{}[\]\\`]/g, " ").replace(/\s+/g, " ").trim();
  if (!propre || [...propre].length > MAX_TERME || propre.split(" ").length > MAX_MOTS_TERME) return "";
  return propre;
}

/** Les termes dans l'ordre donné, chacun une fois (casse et accents confondus), dans les bornes de la liste. Un
 *  candidat est un terme, ou une liste de variantes dont la première qui tient est gardée. `mots` et `caracteres` :
 *  les bornes de cette part ; `deja` : les termes déjà pris ailleurs, qui ne reviennent pas. */
export function borner(candidats, { mots = MAX_MOTS, caracteres = MAX_CARACTERES_MOTS, deja = [] } = {}) {
  const vus = new Set(deja.map(cleDe));
  const garde = [];
  let total = 0;
  for (const c of candidats) {
    if (garde.length >= mots) break;
    const t = (Array.isArray(c) ? c : [c]).map(terme).find(Boolean);
    if (!t) continue;
    const cle = cleDe(t);
    const n = [...t].length;
    if (!cle || vus.has(cle) || total + n > caracteres) continue;
    vus.add(cle);
    garde.push(t);
    total += n;
  }
  return garde;
}

// Le doublon se juge sans casse ni accents ; un nom sans lettre latine (cyrillique, arabe), en minuscules.
const cleDe = (t) => plat(t) || String(t).toLowerCase();
const longueur = (termes) => termes.reduce((n, t) => n + [...t].length, 0);
// La part réservée aux communes (Julien, 14.12.2026) : un tiers de la liste ; ce qu'elles ne prennent pas va aux clients,
// et ce que les clients laissent revient aux communes.
const PART_COMMUNES = { mots: Math.floor(MAX_MOTS / 3), caracteres: Math.floor(MAX_CARACTERES_MOTS / 3) };

/** `limite` : une promesse qui, tenue, rend les mots déjà lus sans attendre les autres.
 *  Les mots-clés du courtier connecté : ses clients, les lieux de ses biens (commune, quartier, rue), les communes de ses recherches. */
export async function motsCles(env, config, session, github, { limite, attendre = () => {} } = {}) {
  const borne = (p) => { let t; return Promise.race([p, new Promise((ok) => { t = setTimeout(ok, DELAI_MOTS, []); limite?.then(() => ok([])); })]).finally(() => clearTimeout(t)); };
  // Laissés par la réponse, les biens finissent de se lire après elle : la dictée suivante les trouve en mémoire.
  const lieux = communesDesBiens(config, github, session.courtier);
  attendre(lieux);
  const [recherches, communesBiens] = await Promise.all([borne(recherchesDe(env, session.courtier)), borne(lieux)]);
  // « Prénom Nom », ou le nom seul si le tout ne tient pas dans un terme.
  const clients = recherches.map((r) => [`${r.prenom || ""} ${r.nom || ""}`, r.nom || ""]);
  const communes = [...communesBiens, ...recherches.flatMap((r) => r.communes)];
  const reste = (pris) => ({ mots: MAX_MOTS - pris.length, caracteres: MAX_CARACTERES_MOTS - longueur(pris), deja: pris });
  const part = borner(communes, PART_COMMUNES);
  const noms = borner(clients, reste(part));
  const suite = borner(communes, reste([...part, ...noms]));
  return [...noms, ...part, ...suite];
}

// Les recherches du courtier, la plus récemment changée d'abord : une lecture, sans créer de table ni reprendre R2
// (gestion/recherches-d1.mjs le fait à l'ouverture des clients). Sans base, ou avant sa création : aucune.
async function recherchesDe(env, courtier) {
  const db = env.RECHERCHES;
  if (!db) return [];
  try {
    const { results } = await db.prepare("SELECT prenom, nom, communes FROM recherches WHERE courtier = ? ORDER BY modifie DESC LIMIT ?")
      .bind(courtier, MAX_MOTS).all();
    return results.map((l) => {
      let communes = [];
      try { communes = JSON.parse(l.communes || "[]"); } catch {}
      return { prenom: l.prenom, nom: l.nom, communes: Array.isArray(communes) ? communes.filter((c) => typeof c === "string") : [] };
    });
  } catch (e) {
    console.error("dictée : recherches illisibles", e.message);
    return [];
  }
}

// Les communes des biens, par courtier, lues dans le dépôt et gardées 10 minutes par isolat. Seul le résultat est
// gardé, jamais une lecture en cours : chaque requête sans résultat valable lit elle-même. Un échec n'est pas gardé.
let biens = { quand: 0, par: null };
export const oublierBiens = () => { biens = { quand: 0, par: null }; };

// Les lieux d'un bien : sa commune, puis les morceaux de son adresse (quartier, rue), sans les numéros ni le code postal
// (Julien, 14.12.2026 : « route de Floris » pour Florissant). « Florissant, 1206 Genève » donne Florissant et Genève.
export function lieuxDu(a) {
  const morceaux = String(a?.adresse || "").split(",").map((m) => m.replace(/\b\d+\w*/gu, " ").replace(/\s+/g, " ").trim());
  return [a?.localite, ...morceaux].filter((m) => typeof m === "string" && /\p{L}/u.test(m)).map((m) => m.trim());
}

async function communesDesBiens(config, github, courtier) {
  try {
    if (!biens.par || Date.now() - biens.quand > DUREE_BIENS) {
      const { textes } = await lire(config, github);
      const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
      const par = new Map();
      for (const a of [...(donnees.annonces || []), ...(donnees.masquees || [])]) {
        if (!a?.courtier) continue;
        if (!par.has(a.courtier)) par.set(a.courtier, []);
        par.get(a.courtier).push(...lieuxDu(a));
      }
      biens = { quand: Date.now(), par };
    }
    return biens.par.get(courtier) || [];
  } catch (e) {
    console.error("dictée : biens illisibles", e.message);
    return [];
  }
}
