// Les pages d'un site fabriquées depuis D1, à la demande : l'accueil, les fiches et le plan du site.
//
// Le chemin d'une requête :
//   1. la version de D1 (versionDe, gardée 2 secondes dans l'isolat) ;
//   2. la page de cette version et de ce déploiement dans le cache (https://rendu/<client>/<site>/<version>-<empreinte><chemin>,
//      l'empreinte : les habillages, le SiteRendu, le code du rendu et le commit du déploiement, voir empreinteDe) ;
//   3. sinon, la page fabriquée depuis D1 (source.mjs, page.mjs ; le taux et les communes traduites aussi), rangée
//      sous sa version et sous https://rendu/<client>/<site>/dernier<chemin>, la dernière copie, gardée 24 heures.
// Une écriture fait avancer la version, un déploiement change l'empreinte : la page suivante est refaite, jamais
// celle d'avant servie. L'ETag porte les deux : "d<version>-<empreinte>".
//
// D1 ne répond pas, met plus de 3 secondes (opts.delai), ou la fabrication échoue : la dernière copie si elle a moins de 24 heures, sinon 503 sans un
// mot. Une fiche qui n'est pas du site (supprimée, masquée, d'un autre site, sans photo) : 404 marqué
// « x-rendu: absent », que le worker habille de sa page 404 ; ses dernières copies, dans les deux langues, sont
// effacées (dans ce point de présence seulement : le cache de Cloudflare est propre à chacun).
//
// La fiche d'un mandat hors marché sort marquée « x-rendu-prive: 1 » : le worker ne la sert que par la porte de son
// bien, et retire la marque avant la sortie.
//
// Les copies rangées portent leur heure de fabrication (x-rendu-fabrique) ; une copie servie depuis le cache et
// vieille de plus d'une heure est rangée de nouveau, à l'heure de la requête : une page que rien ne change garde
// ainsi sa dernière copie fraîche, et D1 en panne la sert encore le lendemain.
//
// Un échec de D1 se retient RETENIR_ECHEC millisecondes dans l'isolat, et le rendu sert d'ici là la dernière copie,
// ou 503, sans interroger D1. Une lecture de la version qui échoue ou dépasse le délai retient toute la base. Une
// fabrication qui échoue ou dépasse le délai ne retient que sa page : une adresse lente ou cassée, demandée par un
// robot, ne met pas le reste du site sur ses copies. Une page absente (404) n'est pas un échec. En temps normal,
// rien n'est retenu : une écriture se voit toujours en 2 secondes.
//
// Une fiche que D1 dit absente (404) est gardée pour sa version et son empreinte (l'étiquette), par base et par
// chemin, au plus ABSENTES_MAX adresses par base : tant que l'étiquette ne change pas, la même adresse rend 404
// sans relire D1. Une écriture fait avancer la version : le bien créé se voit à la requête suivante, en 2 secondes
// au plus, comme toute écriture. Une rafale d'adresses inventées remplace les plus anciennes, sans faire grossir
// la mémoire.
//
// Chaque réponse du rendu porte un en-tête Server-Timing, des durées seulement, en millisecondes : d1 (la lecture de
// la version), fab (la fabrication, si elle a lieu) et rendu (le tout). Rien de la page ni de son état : ni chemin,
// ni version, ni base, ni erreur, ni issue du cache. Une version non lue (échec retenu) donne d1;dur=0, comme une
// version gardée dans l'isolat. Dans un Worker, performance.now() n'avance qu'aux entrées-sorties : les durées
// comptent l'attente de D1 et du cache, pas le calcul (la fabrication d'une page en mémoire peut donner 0). Le
// worker y ajoute ses propres lectures (_worker.js, minutage).
//
// Aucune dépendance : ce module tourne dans le worker comme dans les scripts Node. Le cache par défaut,
// caches.default, n'est lu qu'à l'appel.

import { pageAccueil, pageFiche, planDuSite } from "./page.mjs";
import { biensDuSite } from "./tete.mjs";
import { CODE_DU_RENDU } from "./deploiement.mjs";
import { annonceDuSite, avecRecents, communesDe, rangsRecentsDe, resumesDuSite, tauxDe, versionDe } from "./source.mjs";
import { CLIENT } from "../site.mjs";

const JOUR = 24 * 3600 * 1000;
/** Au-delà, une lecture de D1 compte comme une panne. */
export const DELAI_D1 = 3000;
/** Combien de temps un échec de D1 se retient dans l'isolat (comme RELIRE_PRIVES de _worker.js). */
export const RETENIR_ECHEC = 5000;
/** Combien d'adresses absentes (404) se gardent par base : au-delà, les plus anciennes s'oublient. */
export const ABSENTES_MAX = 500;
const RAFRAICHIR = 3600 * 1000;
const SLUG = /^[a-z0-9-]{1,120}$/;
// Le jeton Mapbox public, comme l'exige scripts/myproperties-site-marbella.py ; un jeton secret (sk.…) est ignoré.
const JETON_MAPBOX = /^pk\.[A-Za-z0-9._-]+$/;
const HTML = "text/html; charset=utf-8";
const XML = "application/xml; charset=utf-8";

/** Ce qu'un chemin demande au rendu, ou null : l'accueil, une fiche, le plan du site. */
export function routeDe(chemin) {
  if (chemin === "/") return { genre: "accueil", langue: "fr" };
  if (chemin === "/en/") return { genre: "accueil", langue: "en" };
  if (chemin === "/sitemap.xml") return { genre: "plan" };
  const m = /^(\/en)?\/property\/([^/]+)$/.exec(chemin);
  if (m && SLUG.test(m[2])) return { genre: "fiche", langue: m[1] ? "en" : "fr", slug: m[2] };
  return null;
}

// Le SiteRendu de la requête : le taux de D1 s'il y en a un, sinon celui du site ; les communes traduites de D1
// quand elles sont lues ; le jeton Mapbox de l'environnement pour un site qui veut le fond de carte (site.mapbox),
// jamais un autre.
function siteAvec(site, env, taux, communes) {
  const jeton = String(env.MAPBOX_TOKEN ?? "").trim();
  return { ...site, taux: taux ?? site.taux, communes: communes ?? site.communes, mapbox: site.mapbox && JETON_MAPBOX.test(jeton) ? jeton : null };
}

// ── L'empreinte du déploiement ────────────────────────────────────

// Par site (site.cle) : la dernière empreinte calculée et ce qui l'a donnée. Une valeur, jamais une promesse.
const empreintes = new Map();

async function sha256(texte) {
  const octets = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte)));
  return [...octets].map((o) => o.toString(16).padStart(2, "0")).join("");
}

/**
 * Douze signes hexadécimaux du SHA-256 des habillages, du SiteRendu (empreintes « ?v= » comprises), du code du rendu
 * (code : CODE_DU_RENDU, l'empreinte de rendu/ écrite par scripts/myproperties-mise-en-ligne.py) et de
 * env.CF_PAGES_COMMIT_SHA quand il existe. Calculée une fois par isolat et par site, et de nouveau seulement si le
 * site, les habillages, le code ou le commit changent.
 */
export async function empreinteDe(site, habillages, env, code = CODE_DU_RENDU) {
  const commit = String(env.CF_PAGES_COMMIT_SHA ?? "");
  const deploiement = `${code}:${commit}`;
  const gardee = empreintes.get(site.cle);
  // Le même objet site : sa description n'a pas changé, sans la refaire ; un autre objet est décrit et comparé.
  const description = gardee && gardee.site === site ? gardee.description : JSON.stringify(site);
  if (gardee && gardee.habillages === habillages && gardee.deploiement === deploiement && gardee.description === description) {
    gardee.site = site;
    return gardee.valeur;
  }
  const noms = Object.keys(habillages ?? {}).sort();
  const texte = JSON.stringify([code, commit, description, noms.map((n) => [n, habillages[n]])]);
  const valeur = (await sha256(texte)).slice(0, 12);
  empreintes.set(site.cle, { site, habillages, deploiement, description, valeur });
  return valeur;
}

// Une promesse bornée : au-delà de ms millisecondes, elle lève.
function borne(promesse, ms) {
  let minuteur;
  const delai = new Promise((_, refuser) => {
    minuteur = setTimeout(() => refuser(new Error(`D1 : pas de réponse en ${ms} ms`)), ms);
  });
  return Promise.race([promesse, delai]).finally(() => clearTimeout(minuteur));
}

// ── Les échecs retenus ────────────────────────────────────────────

// Par base : l'heure jusqu'à laquelle elle n'est plus interrogée. Par base et par chemin : de même pour une page seule.
// Des heures, jamais une promesse ni une erreur.
const echecsDeBase = new WeakMap();
const echecsDePage = new WeakMap(); // base → Map(chemin → heure)
// Par base : les adresses que D1 dit absentes, avec l'étiquette (<version>-<empreinte>) qui l'a dit.
const absentes = new WeakMap(); // base → Map(chemin → étiquette)

function absente(db, chemin, etiquette) {
  return absentes.get(db)?.get(chemin) === etiquette;
}

function noterAbsente(db, chemin, etiquette) {
  let table = absentes.get(db);
  if (!table) absentes.set(db, (table = new Map()));
  table.delete(chemin);
  // L'ordre d'insertion de la Map : la plus ancienne part la première.
  while (table.size >= ABSENTES_MAX) table.delete(table.keys().next().value);
  table.set(chemin, etiquette);
}

function retenu(db, chemin, maintenant) {
  return (echecsDeBase.get(db) || 0) > maintenant || (echecsDePage.get(db)?.get(chemin) || 0) > maintenant;
}

function retenir(db, chemin, maintenant, toutLeSite) {
  const jusqua = maintenant + RETENIR_ECHEC;
  if (toutLeSite) {
    echecsDeBase.set(db, jusqua);
    return;
  }
  let pages = echecsDePage.get(db);
  if (!pages) echecsDePage.set(db, (pages = new Map()));
  for (const [c, h] of pages) if (h <= maintenant) pages.delete(c);
  pages.set(chemin, jusqua);
}

// ── Le minutage (Server-Timing) ───────────────────────────────────

const instant = () => globalThis.performance?.now?.() ?? Date.now();
const ms = (duree) => Math.round(duree * 10) / 10;

/** Le texte de Server-Timing d'une réponse du rendu : des noms fixes et des durées, rien de la page ni de son état. */
function minutage(t, debut) {
  const parts = [];
  // Une version non lue (échec retenu) : 0, comme une version gardée dans l'isolat.
  if (t.d1 !== null) parts.push(`d1;dur=${ms(t.d1)}`);
  if (t.fab !== null) parts.push(`fab;dur=${ms(t.fab)}`);
  parts.push(`rendu;dur=${ms(instant() - debut)}`);
  return parts.join(", ");
}

// La page d'une version, fabriquée depuis D1 : {corps, type, prive}, ou null pour une fiche qui n'est pas du site.
// prive : la fiche d'un mandat hors marché, qui n'a jamais de dernière copie.
async function fabriquer(route, db, site, version, env, habillages) {
  if (route.genre === "plan") {
    const { annonces } = await resumesDuSite(db, site, version);
    return { corps: planDuSite(annonces, site), type: XML };
  }
  const habillage = habillages?.[`${route.genre}.${route.langue}`];
  if (typeof habillage !== "string") throw new Error(`habillage ${route.genre}.${route.langue} absent`);
  if (route.genre === "fiche") {
    const [annonce, taux, communes] = await Promise.all([annonceDuSite(db, site, route.slug), tauxDe(db, version), communesDe(db, version)]);
    if (!annonce || biensDuSite([annonce], site).length === 0) return null;
    return { corps: pageFiche(habillage, annonce, route.langue, siteAvec(site, env, taux, communes)), type: HTML, prive: !!annonce.prive };
  }
  const [{ annonces }, rangs, taux] = await Promise.all([resumesDuSite(db, site, version), rangsRecentsDe(db, version), tauxDe(db, version)]);
  const grille = avecRecents(biensDuSite(annonces, site), rangs);
  return { corps: pageAccueil(habillage, grille, route.langue, siteAvec(site, env, taux)), type: HTML };
}

// La réponse au visiteur ; la fiche d'un mandat hors marché porte « x-rendu-prive: 1 », que le worker retire. Les deux
// en-têtes que Pages posait sur les fichiers du déploiement (sans Access-Control-Allow-Origin) la suivent.
function reponse(page, enTete) {
  return new Response(enTete ? null : page.corps, {
    status: 200,
    headers: {
      "Content-Type": page.type,
      "Cache-Control": "public, max-age=0, must-revalidate",
      ETag: `"d${page.etiquette}"`,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      ...(page.prive ? { "x-rendu-prive": "1" } : {}),
    },
  });
}

// Le 404 d'une fiche qui n'est pas du site, que le worker habille de sa page 404.
const introuvableDuRendu = () => new Response(null, { status: 404, headers: { "x-rendu": "absent", "Cache-Control": "no-store" } });

// La copie rangée dans le cache : 24 heures au plus, avec son étiquette (<version>-<empreinte>) et son heure de
// fabrication.
function copie(page) {
  return new Response(page.corps, {
    headers: {
      "Content-Type": page.type,
      "Cache-Control": "public, max-age=86400",
      "x-rendu-version": page.etiquette,
      "x-rendu-fabrique": String(page.fabrique),
      ...(page.prive ? { "x-rendu-prive": "1" } : {}),
    },
  });
}

// Une copie du cache relue, ou null si elle manque ou ne se lit pas.
async function relire(cache, cle) {
  if (!cache) return null;
  try {
    const r = await cache.match(cle);
    if (!r) return null;
    const etiquette = r.headers.get("x-rendu-version");
    const fabrique = Number(r.headers.get("x-rendu-fabrique"));
    if (!etiquette || !/^\d+-[0-9a-f]+$/.test(etiquette) || !Number.isFinite(fabrique)) return null;
    return { corps: await r.text(), type: r.headers.get("Content-Type") || HTML, etiquette, fabrique, prive: r.headers.get("x-rendu-prive") === "1" };
  } catch (e) {
    console.error("rendu : cache illisible", e?.message);
    return null;
  }
}

// Range une page sous chaque clé ; un cache qui refuse n'empêche pas de servir. La fiche d'un mandat hors marché
// n'est rangée que sous sa clé versionnée, et ses dernières copies sont effacées : une panne de D1 ne la sert
// jamais sans sa porte.
async function ranger(cache, cles, page, derniersDeLaFiche = []) {
  if (!cache) return;
  try {
    if (page.prive) {
      await Promise.all([cache.put(cles[0], copie(page)), ...derniersDeLaFiche.map((c) => cache.delete(c))]);
      return;
    }
    await Promise.all(cles.map((cle) => cache.put(cle, copie(page))));
  } catch (e) {
    console.error("rendu : cache refusé", e?.message);
  }
}

/**
 * La lecture de la version de D1 lancée d'avance pour le chemin (le worker la lance au début de la requête, en même
 * temps que ses lectures R2), ou null : sans base, ou pendant un échec retenu pour ce chemin, rien n'est lu. Une
 * lecture en échec ne rejette jamais sans être attendue : servirPage, qui la reçoit (opts.version), la juge comme la
 * sienne. Elle n'est partagée qu'avec sa requête, jamais avec une autre (source.mjs).
 */
export function lancerVersion(env, chemin, horloge = Date.now) {
  const db = env.ANNONCES;
  if (!db || !routeDe(chemin) || retenu(db, chemin, horloge())) return null;
  const lecture = versionDe(db, horloge());
  lecture.catch(() => {});
  return lecture;
}

/**
 * La page du chemin, fabriquée depuis D1 (env.ANNONCES), ou null si le chemin n'est pas pour le rendu.
 * site : le SiteRendu (site.cle : la valeur de la colonne site de D1). opts :
 *   cache       le cache (match, put, delete) ; caches.default par défaut, aucun s'il n'y en a pas ;
 *   habillages  {"fiche.fr", "fiche.en", "accueil.fr", "accueil.en"} : les textes de rendu/habillage/*.mjs ;
 *   horloge     l'heure en millisecondes (Date.now par défaut) ;
 *   delai       le temps laissé à D1, en millisecondes (DELAI_D1 par défaut) ;
 *   code        l'empreinte du code du rendu (CODE_DU_RENDU par défaut) ;
 *   version     la lecture de la version déjà lancée pour cette requête (lancerVersion), ou null : elle est lue ici.
 *               Server-Timing (d1) mesure alors ce qu'il reste à l'attendre, pas la lecture entière.
 */
export async function servirPage(request, env, url, site, { cache = globalThis.caches?.default ?? null, habillages, horloge = Date.now, delai = DELAI_D1, code = CODE_DU_RENDU, version: versionLancee = null } = {}) {
  const route = routeDe(url.pathname);
  if (!route || (request.method !== "GET" && request.method !== "HEAD")) return null;
  const enTete = request.method === "HEAD";
  // Les clés du cache portent le client, puis le site : deux clients ne partagent jamais une copie.
  const base = `https://rendu/${CLIENT.cle}/${site.cle}/`;
  const dernier = `${base}dernier${url.pathname}`;
  // Une fiche absente perd ses dernières copies dans les deux langues.
  const derniersDeLaFiche = route.genre === "fiche" ? [`${base}dernier/property/${route.slug}`, `${base}dernier/en/property/${route.slug}`] : [];
  const db = env.ANNONCES;

  const debut = instant();
  // Ce que dit Server-Timing : la durée de la lecture de la version et de la fabrication.
  const t = { d1: null, fab: null };
  let retenue = false;
  const minutee = (r) => {
    r.headers.set("Server-Timing", minutage(t, debut));
    return r;
  };

  let page;
  // L'étape en cours, pour savoir quel échec retenir : la version, puis la fabrication.
  let etape = null;
  try {
    if (!db) throw new Error("ANNONCES absent");
    if (retenu(db, url.pathname, horloge())) {
      retenue = true;
      t.d1 = 0;
      throw new Error("D1 en échec récent");
    }
    const empreinte = await empreinteDe(site, habillages, env, code);
    etape = "version";
    const avantD1 = instant();
    let version;
    try {
      version = await borne(versionLancee ?? versionDe(db, horloge()), delai);
    } finally {
      t.d1 = instant() - avantD1;
    }
    etape = null;
    const etiquette = `${version}-${empreinte}`;
    const cle = `${base}${etiquette}${url.pathname}`;
    // Une adresse déjà dite absente à cette étiquette : 404 sans relire D1 (ses dernières copies sont déjà effacées).
    if (absente(db, url.pathname, etiquette)) return minutee(introuvableDuRendu());
    const enCache = await relire(cache, cle);
    if (enCache && enCache.etiquette === etiquette) {
      if (horloge() - enCache.fabrique > RAFRAICHIR) await ranger(cache, [cle, dernier], { ...enCache, fabrique: horloge() }, derniersDeLaFiche);
      return minutee(reponse(enCache, enTete));
    }
    etape = "fabrication";
    const avantFab = instant();
    let fabriquee;
    try {
      fabriquee = await borne(fabriquer(route, db, site, version, env, habillages), delai);
    } finally {
      t.fab = instant() - avantFab;
    }
    etape = null;
    if (!fabriquee) {
      try {
        if (cache) await Promise.all(derniersDeLaFiche.map((c) => cache.delete(c)));
      } catch (e) {
        console.error("rendu : cache refusé", e?.message);
      }
      noterAbsente(db, url.pathname, etiquette);
      return minutee(introuvableDuRendu());
    }
    page = { ...fabriquee, etiquette, fabrique: horloge() };
    await ranger(cache, [cle, dernier], page, derniersDeLaFiche);
  } catch (e) {
    // La version qui échoue : toute la base ; une fabrication en erreur ou trop lente : cette page seule.
    if (db && etape) retenir(db, url.pathname, horloge(), etape === "version");
    if (!retenue) console.error("rendu : D1 indisponible", e?.message);
    const copieGardee = await relire(cache, dernier);
    if (copieGardee && horloge() - copieGardee.fabrique <= JOUR) return minutee(reponse(copieGardee, enTete));
    return minutee(new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } }));
  }
  return minutee(reponse(page, enTete));
}
