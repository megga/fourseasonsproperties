// Les mots de passe du site et des biens privés, changés depuis la gestion.
//
// Demande de Julien, 12.11.2026 : Grégory change lui-même, quand il veut, le
// mot de passe d'entrée du site et celui de chaque bien privé, et peut les
// copier pour les transmettre. Ils ne vivent donc plus seulement dans les
// variables de Cloudflare (illisibles, et qu'on ne change que dans le tableau
// de bord) : ils sont rangés dans R2, sous une clé que le worker ne sert
// jamais (le « / » de « acces/… » est refusé par fichier() de _worker.js).
//
// Chiffrés (AES-GCM, clé tirée de GESTION_SECRET) : le bucket n'a pas
// d'adresse publique, mais un mot de passe ne se range pas en clair. Ils
// doivent rester lisibles par la gestion, puisqu'on les copie pour les
// transmettre : ce sont des codes d'accès à partager, pas des identifiants.
//
// Les variables de Cloudflare restent le repli : MYPROPERTIES_ACCES pour le
// site, MYPROPERTIES_OFFMARKET_<CLE> pour un bien, tant que la gestion n'en a
// pas fixé un autre.
//
// Importé par _worker.js (les portes) et par gestion/actions.mjs (les
// changements). Le worker garde ce qu'il a lu quelques secondes : un
// changement fait ailleurs s'applique partout en moins de 10 secondes, et
// tout de suite dans l'instance qui l'a fait.

import { reprendreAnciens, slugActuel } from "./renommes.mjs";

const CLE_R2 = "acces/mots-de-passe.json";
const DUREE_CACHE = 10 * 1000;
let cache = { expire: 0, valeur: null };

const vide = () => ({ site: "", biens: {}, portes: {}, cadenas: "", cles: {} });

async function cleChiffrement(secret) {
  const brut = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("acces:" + secret));
  return crypto.subtle.importKey("raw", brut, "AES-GCM", false, ["encrypt", "decrypt"]);
}

const b64 = (octets) => btoa(String.fromCharCode(...new Uint8Array(octets)));
const deb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Les mots de passe enregistrés : { site, biens: { <slug>: <mot de passe> }, portes, cadenas }. */
export async function lireAcces(env) {
  if (cache.valeur && cache.expire > Date.now()) return cache.valeur;
  let valeur = vide();
  const secret = env.GESTION_SECRET || "";
  if (env.PHOTOS && secret.length >= 32) {
    try {
      const objet = await env.PHOTOS.get(CLE_R2);
      if (objet) {
        const { iv, donnees } = JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer()));
        const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deb64(iv) }, await cleChiffrement(secret), deb64(donnees));
        const lu = JSON.parse(new TextDecoder().decode(clair));
        valeur = { site: String(lu.site || ""), biens: lu.biens && typeof lu.biens === "object" ? lu.biens : {},
          portes: lu.portes && typeof lu.portes === "object" ? lu.portes : {},
          // Le mot de passe du cadenas des annonces (gestion/cadenas.mjs).
          cadenas: typeof lu.cadenas === "string" ? lu.cadenas : "",
          // Le mot de passe propre à chaque bien, quand son site est verrouillé (verrou, plus bas).
          // Un bien renommé garde le mot de passe rangé sous son ancien slug (gestion/renommes.mjs).
          cles: reprendreAnciens(lu.cles && typeof lu.cles === "object" ? lu.cles : {}) };
      }
    } catch (e) {
      // Illisible (secret changé, objet abîmé) : on retombe sur les variables.
      console.error("acces", e.message);
    }
  }
  cache = { expire: Date.now() + DUREE_CACHE, valeur };
  return valeur;
}

export async function ecrireAcces(env, valeur) {
  const secret = env.GESTION_SECRET || "";
  if (!env.PHOTOS || secret.length < 32) throw new Error("Le stockage des mots de passe n'est pas configuré.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const donnees = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cleChiffrement(secret),
    new TextEncoder().encode(JSON.stringify(valeur)));
  await env.PHOTOS.put(CLE_R2, new TextEncoder().encode(JSON.stringify({ v: 1, iv: b64(iv), donnees: b64(donnees) })),
    { httpMetadata: { contentType: "application/json" } });
  cache = { expire: Date.now() + DUREE_CACHE, valeur };
}

/** Pour les tests : oublier ce qui a été lu. */
export function oublierAcces() {
  cache = { expire: 0, valeur: null };
  cachePortes.clear();
  cacheVerrous.clear();
  cacheOuverture = { expire: 0, valeur: false };
}

// ─── La porte d'un site public (Greg, 14.11.2026) ─────────────────
//
// fspdubai.com et fspmarbella.com sont publics ; Greg peut fermer chacun
// derrière un mot de passe, et le rouvrir, depuis la gestion ou par Alix
// (Dubaï depuis le 15.11.2026). Le worker de ces sites n'a
// pas GESTION_SECRET : il ne lit donc pas le magasin chiffré ci-dessus, mais
// un objet à part, « acces/porte-<site>.json », qui ne porte que l'état et
// l'empreinte (SHA-256) du mot de passe, jamais le mot de passe lui-même.
// Le mot de passe en clair, pour le copier et le transmettre, reste dans le
// magasin chiffré (portes.<site>), comme les autres.
export const PORTES = ["dubai", "marbella"];
const cachePortes = new Map();

export async function empreinte(texte) {
  const octets = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(texte)));
  return Array.from(new Uint8Array(octets)).map((o) => o.toString(16).padStart(2, "0")).join("");
}

/** La porte d'un site : { actif, empreinte }. Fermée seulement si l'objet le dit. */
export async function lirePorte(env, site) {
  const garde = cachePortes.get(site);
  if (garde && garde.expire > Date.now()) return garde.valeur;
  let valeur = { actif: false, empreinte: "" };
  if (env.PHOTOS) {
    try {
      const objet = await env.PHOTOS.get(`acces/porte-${site}.json`);
      if (objet) {
        const lu = JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer()));
        if (lu.actif === true && /^[0-9a-f]{64}$/.test(String(lu.empreinte || ""))) valeur = { actif: true, empreinte: lu.empreinte };
      }
    } catch (e) {
      console.error("porte", e.message);
    }
  }
  cachePortes.set(site, { expire: Date.now() + DUREE_CACHE, valeur });
  return valeur;
}

/** Ouvre ou ferme la porte d'un site (le magasin chiffré est écrit à part, par l'appelant). */
export async function ecrirePorte(env, site, actif, motDePasse) {
  if (!env.PHOTOS) throw new Error("Le stockage des mots de passe n'est pas configuré.");
  const valeur = { actif: !!actif, empreinte: actif ? await empreinte(motDePasse) : "" };
  await env.PHOTOS.put(`acces/porte-${site}.json`, new TextEncoder().encode(JSON.stringify(valeur)),
    { httpMetadata: { contentType: "application/json" } });
  cachePortes.set(site, { expire: Date.now() + DUREE_CACHE, valeur });
}

// ─── Le site de Genève ouvert au public (Greg, 16.11.2026) ─────────
//
// « Pouvoir l'activer et le désactiver comme les 2 autres. » Le site de Genève
// reste fermé par défaut, sous le mot de passe du site (acces.site, ou la
// variable MYPROPERTIES_ACCES) ; Greg peut l'ouvrir à tous, et le refermer.
// L'état vit à part, dans « acces/ouverture-geneve.json » : { ouvert: true }.
// Ouvert seulement si l'objet le dit ; illisible ou absent, le site reste fermé.
// Les fiches off-market, la gestion et les biens masqués ne changent pas.
export const SITE_PRINCIPAL = "geneve";
const CLE_OUVERTURE = "acces/ouverture-geneve.json";
let cacheOuverture = { expire: 0, valeur: false };

/** Le site de Genève est-il ouvert à tous ? */
export async function lireOuverture(env) {
  if (cacheOuverture.expire > Date.now()) return cacheOuverture.valeur;
  let valeur = false;
  if (env.PHOTOS) {
    try {
      const objet = await env.PHOTOS.get(CLE_OUVERTURE);
      if (objet) valeur = JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer())).ouvert === true;
    } catch (e) {
      console.error("ouverture", e.message);
    }
  }
  cacheOuverture = { expire: Date.now() + DUREE_CACHE, valeur };
  return valeur;
}

export async function ecrireOuverture(env, ouvert) {
  if (!env.PHOTOS) throw new Error("Le stockage des mots de passe n'est pas configuré.");
  await env.PHOTOS.put(CLE_OUVERTURE, new TextEncoder().encode(JSON.stringify({ ouvert: !!ouvert })),
    { httpMetadata: { contentType: "application/json" } });
  cacheOuverture = { expire: Date.now() + DUREE_CACHE, valeur: !!ouvert };
}

// ─── Le verrou des fiches (Greg, 22.11.2026) ──────────────────────
//
// « Qu'on puisse locker tous les biens avec un mot de passe différent, pour que
// si le website est ouvert, les personnes puissent avoir un aperçu de ce qu'il
// y a en vente, et que s'ils cliquent dessus, ils ne puissent pas avoir plus
// d'informations. » Un clic par site, depuis la gestion ou par Alix : chaque
// carte reste dans la grille, mais la fiche de chaque bien demande son propre
// mot de passe, que Greg donne à qui il veut.
//
// « acces/verrou-<site>.json » : { actif, biens: { <slug>: <empreinte> } }. Comme
// pour la porte d'un site public, seules les empreintes (SHA-256) y sont : les
// workers de Marbella et Dubaï n'ont pas GESTION_SECRET. Les mots de passe en
// clair, pour les copier, sont dans le magasin chiffré (cles.<slug>). Un bien
// sans empreinte reste fermé : la gestion lui en crée une à l'ouverture suivante.
export const VERROUS = ["geneve", "marbella", "dubai"];
const cacheVerrous = new Map();

/** Le site d'une annonce : marbella, dubai, ou geneve pour tout le reste. */
export const siteDe = (annonce) => (["marbella", "dubai"].includes(annonce?.localite_slug) ? annonce.localite_slug : "geneve");

/** Le verrou d'un site : { actif, biens }. Ouvert si l'objet manque ou ne se lit pas. */
// UN MOT DE PASSE SERT UNE FOIS, CINQ MINUTES (Greg, 22.11.2026, vocaux de 22:05 et 22:29). Dès qu'il ouvre un bien,
// le site le « brûle » : son empreinte quitte « biens » et passe dans « brules » ; la gestion (ou Alix) en crée un
// nouveau à sa prochaine lecture. La visite ouverte reste valable cinq minutes (« ouverts » : l'empreinte du cookie
// du visiteur et sa fin), puis la fiche se referme.
export const DUREE_OUVERT = 5 * 60;
const HEX = /^[0-9a-f]{64}$/;
const SLUG_VERROU = /^[a-z0-9-]{1,120}$/;

/** L'objet du verrou tel que rangé, nettoyé : { actif, biens, brules, ouverts } (sans les visites finies). */
async function lireVerrouBrut(env, site) {
  return (await lireVerrouObjet(env, site)).valeur;
}

/** Le verrou tel que rangé, avec son etag pour une écriture conditionnelle : { valeur, etag, illisible }. */
async function lireVerrouObjet(env, site) {
  const vide = { actif: false, biens: {}, brules: {}, ouverts: {} };
  if (!env.PHOTOS) return { valeur: vide, etag: null, illisible: true };
  try {
    const objet = await env.PHOTOS.get(`acces/verrou-${site}.json`);
    if (!objet) return { valeur: vide, etag: null, illisible: false };
    const lu = JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer()));
    const table = (v) => Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).filter(([slug, h]) => SLUG_VERROU.test(slug) && HEX.test(String(h))));
    const maintenant = Math.floor(Date.now() / 1000);
    const ouverts = {};
    for (const [slug, liste] of Object.entries(lu.ouverts && typeof lu.ouverts === "object" ? lu.ouverts : {})) {
      const vivants = (Array.isArray(liste) ? liste : []).filter((o) => o && HEX.test(String(o.h)) && Number.isInteger(o.fin) && o.fin > maintenant).slice(-20);
      if (SLUG_VERROU.test(slug) && vivants.length) ouverts[slug] = vivants;
    }
    return { valeur: { actif: lu.actif === true, biens: reprendreAnciens(table(lu.biens)), brules: reprendreAnciens(table(lu.brules)), ouverts: reprendreAnciens(ouverts) },
      etag: objet.etag || null, illisible: false };
  } catch (e) {
    console.error("verrou", e.message);
    return { valeur: vide, etag: null, illisible: true };
  }
}

async function poserVerrou(env, site, valeur) {
  await env.PHOTOS.put(`acces/verrou-${site}.json`, new TextEncoder().encode(JSON.stringify(valeur)),
    { httpMetadata: { contentType: "application/json" } });
  cacheVerrous.set(site, { expire: Date.now() + DUREE_CACHE, valeur });
}

/** Le verrou d'un site : { actif, biens, brules, ouverts }. Ouvert si l'objet manque ou ne se lit pas. */
export async function lireVerrou(env, site, { frais = false } = {}) {
  const garde = cacheVerrous.get(site);
  if (!frais && garde && garde.expire > Date.now()) return garde.valeur;
  const valeur = await lireVerrouBrut(env, site);
  cacheVerrous.set(site, { expire: Date.now() + DUREE_CACHE, valeur });
  return valeur;
}

/** Écrit le verrou d'un site : son état, et l'empreinte du mot de passe de chacun de ses biens (cles). Un mot de
 *  passe déjà brûlé ne revient pas ; les visites en cours restent. */
export async function ecrireVerrou(env, site, actif, cles) {
  if (!env.PHOTOS) throw new Error("Le stockage des mots de passe n'est pas configuré.");
  const avant = await lireVerrouBrut(env, site);
  const biens = {}, brules = {};
  for (const [slug, mdp] of Object.entries(cles || {})) {
    const h = await empreinte(mdp);
    if (avant.brules[slug] === h) brules[slug] = h;
    else biens[slug] = h;
  }
  await poserVerrou(env, site, { actif: !!actif, biens, brules, ouverts: avant.ouverts });
}

/** Le mot de passe d'un bien vient d'ouvrir sa fiche : il est brûlé, et la visite dure DUREE_OUVERT. Rend la fin. */
export async function brulerCle(env, site, slug, h) {
  const avant = await lireVerrouBrut(env, site);
  if (avant.biens[slug] !== h) return null;
  const fin = Math.floor(Date.now() / 1000) + DUREE_OUVERT;
  const biens = { ...avant.biens };
  delete biens[slug];
  const ouverts = { ...avant.ouverts, [slug]: [...(avant.ouverts[slug] || []), { h, fin }] };
  await poserVerrou(env, site, { ...avant, biens, brules: { ...avant.brules, [slug]: h }, ouverts });
  return fin;
}

/** Les mots de passe d'un bien effacé (Greg, 26.11.2026) : celui du mandat hors marché, celui du verrou et ses
 *  empreintes s'en vont avec lui, rangés sous son slug ou un ancien (gestion/renommes.mjs). Recréé plus tard sous le
 *  même nom, le bien n'en hérite pas ; seule la variable de repli d'un ancien mandat (MYPROPERTIES_OFFMARKET_<CLE>),
 *  qui ne se change que chez Cloudflare, survit. */
export async function oublierMotsDePasse(env, slug, site) {
  const sans = (table) => Object.fromEntries(Object.entries(table).filter(([s]) => slugActuel(s) !== slug));
  const acces = await lireAcces(env);
  if (slug in acces.biens || slug in acces.cles) await ecrireAcces(env, { ...acces, biens: sans(acces.biens), cles: sans(acces.cles) });
  if (!env.PHOTOS) return;
  const verrou = await lireVerrouBrut(env, site);
  if (slug in verrou.biens || slug in verrou.brules || slug in verrou.ouverts) {
    await poserVerrou(env, site, { actif: verrou.actif, biens: sans(verrou.biens), brules: sans(verrou.brules), ouverts: sans(verrou.ouverts) });
  }
}

// Un mot de passe de bien, facile à dicter, comme ceux de la gestion et d'Alix : un mot et quatre chiffres.
const MOTS = ["Leman", "Cedre", "Rive", "Jura", "Saleve", "Bise", "Voile", "Phare", "Iris", "Ambre", "Opale", "Saphir", "Topaze", "Azur", "Nacre", "Perle",
  "Chene", "Erable", "Tilleul", "Olivier", "Lavande", "Glycine", "Riviera", "Lavaux", "Coteau", "Verger", "Jardin", "Terrasse", "Horizon", "Aurore", "Zenith", "Boreal"];
export function genererMotDePasse() {
  const v = crypto.getRandomValues(new Uint32Array(2));
  return MOTS[v[0] % MOTS.length] + "-" + String(v[1] % 10000).padStart(4, "0");
}

/** Donne un mot de passe à chaque bien de ce site qui n'en a pas, et réécrit le verrou. Rend le magasin à jour. */
export async function completerVerrou(env, site, annonces, actif) {
  const acces = await lireAcces(env);
  const cles = { ...acces.cles };
  const { brules } = await lireVerrouBrut(env, site);
  let neuf = false;
  for (const a of annonces) {
    if (siteDe(a) !== site || a.prive) continue;
    // Un mot de passe brûlé (il a déjà ouvert le bien) est remplacé par un neuf.
    if (cles[a.slug] && brules[a.slug] !== await empreinte(cles[a.slug])) continue;
    cles[a.slug] = genererMotDePasse();
    neuf = true;
  }
  const apres = neuf ? { ...acces, cles } : acces;
  if (neuf) await ecrireAcces(env, apres);
  const du = Object.fromEntries(Object.entries(cles).filter(([slug]) => annonces.some((a) => a.slug === slug && siteDe(a) === site)));
  await ecrireVerrou(env, site, actif, du);
  return apres;
}

/** Les biens réservés à des personnes (biens par accès, Greg, 09.12.2026) : chacun reçoit un mot de passe de verrou
 *  s'il n'en a pas ou si le sien a servi (brûlé), et son empreinte entre dans le verrou de son site si elle n'y est
 *  pas. Rien d'autre ne change, l'état actif du verrou non plus. Rien à faire : rien n'est écrit. Le verrou s'écrit
 *  sous condition (etag) : si Greg l'a basculé entre la lecture et l'écriture, son geste l'emporte et rien n'est
 *  écrit ; la lecture suivante de la gestion recommence. Rend le magasin à jour. */
export async function completerBiens(env, site, slugs) {
  let acces = await lireAcces(env);
  if (!env.PHOTOS || !slugs.length) return acces;
  const { valeur: avant, etag, illisible } = await lireVerrouObjet(env, site);
  // Un verrou illisible ne se réécrit pas d'ici : on y perdrait son état.
  if (illisible) return acces;
  const cles = { ...acces.cles }, biens = { ...avant.biens }, brules = { ...avant.brules };
  let neuf = false, change = false;
  for (const slug of slugs) {
    if (!cles[slug] || brules[slug] === await empreinte(cles[slug])) {
      cles[slug] = genererMotDePasse();
      neuf = true;
    }
    const h = await empreinte(cles[slug]);
    if (biens[slug] !== h) {
      biens[slug] = h;
      delete brules[slug];
      change = true;
    }
  }
  if (!neuf && !change) return acces;
  // Le verrou d'abord, puis les mots de passe : la gestion ne montre jamais un mot de passe que le verrou ne connaît
  // pas encore. Le verrou écrit sans les mots de passe (une panne entre les deux), la lecture suivante le reprend.
  const valeur = { actif: avant.actif, biens, brules, ouverts: avant.ouverts };
  const ecrit = await env.PHOTOS.put(`acces/verrou-${site}.json`, new TextEncoder().encode(JSON.stringify(valeur)), {
    httpMetadata: { contentType: "application/json" },
    onlyIf: etag ? { etagMatches: etag } : new Headers({ "If-None-Match": "*" }),
  });
  if (!ecrit) {
    console.error("verrou", site, "changé pendant qu'on le complétait : rien d'écrit");
    return acces;
  }
  cacheVerrous.set(site, { expire: Date.now() + DUREE_CACHE, valeur });
  if (neuf) {
    acces = { ...acces, cles };
    await ecrireAcces(env, acces);
  }
  return acces;
}

/** Un mot de passe acceptable : 6 à 64 caractères, sans espace au bord. */
export function erreurMotDePasse(motDePasse) {
  const m = String(motDePasse ?? "");
  if (m !== m.trim()) return "Pas d'espace au début ni à la fin du mot de passe.";
  if (m.length < 6) return "Le mot de passe doit faire au moins 6 caractères.";
  if (m.length > 64) return "Le mot de passe doit faire 64 caractères au plus.";
  return null;
}

/** La clé d'un bien privé (nom de son cookie et de sa variable de repli). */
export function cleAccesDe(slug) {
  return String(slug).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 48);
}
