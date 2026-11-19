// Les recherches des clients de Greg, et ce qui ne regarde que l'agence sur
// chaque bien : son propriétaire, et avec qui il est partagé s'il n'est pas en
// direct (Greg, 15.11.2026, validé par Julien).
//
// Des données personnelles : jamais dans le dépôt (config/ est publié avec le
// site), jamais sur les sites, jamais vers un visiteur ou un partenaire. Elles
// sont rangées dans R2, chiffrées (AES-GCM, clé tirée de GESTION_SECRET),
// sous « acces/clients.json », que le worker ne sert jamais (le « / » de
// « acces/… » est refusé par fichier() de _worker.js), comme les mots de passe
// (gestion/acces.mjs).
//
// Importé par gestion/actions.mjs, jamais servi. Mêmes appelants que le reste
// de la gestion : l'application (cookie) et Alix (clé, Greg et Julien seulement).
//
//   GET    /api/gestion/clients                         les recherches visibles (avec les biens qui
//                                                       leur correspondent) et le privé des biens
//   POST   /api/gestion/clients/recherches               {client, criteres, notes} → une recherche
//   PUT    /api/gestion/clients/recherches/<id>          les champs donnés remplacent les anciens
//   DELETE /api/gestion/clients/recherches/<id>
//   GET    /api/gestion/clients/recherches/<id>/biens    les biens qui lui correspondent
//   GET    /api/gestion/annonces/<slug>/prive            {proprietaire, partage, recherches}
//   PUT    /api/gestion/annonces/<slug>/prive            {proprietaire?, partage?}
//
// Les droits : un courtier voit ses recherches, un admin toutes ; le privé d'un
// bien suit les droits sur le bien (peutModifier).
//
// La correspondance suit la règle « plus ou moins » de la vitrine
// (gestion/vitrine.mjs, ecartBien), sur tous les biens de l'agence, masqués
// exceptés : la fourchette de budget (90 % du minimum à 110 % du maximum), la
// même famille de type, une chambre de moins et 85 % de la surface. Les
// communes ou zones se lisent dans la commune et le quartier du bien.

import { CHEMIN_DONNEES, lire } from "./depot.mjs";
import { json, peutModifier } from "./serveur.mjs";
import { FAMILLES, chiffresPrix, detailNombre, ecartBien, plat } from "./vitrine.mjs";

export const CLE_CLIENTS = "acces/clients.json";
const MAX_RECHERCHES = 500;
const MAX_BIENS = 20;

const vide = () => ({ recherches: [], biens: {} });

async function cleChiffrement(secret) {
  const brut = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("clients:" + secret));
  return crypto.subtle.importKey("raw", brut, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = (octets) => btoa(String.fromCharCode(...new Uint8Array(octets)));
const deb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function stockage(env) {
  const secret = env.GESTION_SECRET || "";
  if (!env.PHOTOS || secret.length < 32) throw Object.assign(new Error("Le stockage privé (R2) n'est pas relié à la gestion."), { statut: 503 });
  return secret;
}

/** { recherches: [...], biens: { <slug>: {proprietaire, partage} } }, déchiffré. */
export async function lireClients(env) {
  const secret = stockage(env);
  const objet = await env.PHOTOS.get(CLE_CLIENTS);
  if (!objet) return vide();
  // Illisible (secret changé, objet abîmé) : on s'arrête plutôt que d'écraser.
  const { iv, donnees } = JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer()));
  const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deb64(iv) }, await cleChiffrement(secret), deb64(donnees));
  const lu = JSON.parse(new TextDecoder().decode(clair));
  return { recherches: Array.isArray(lu.recherches) ? lu.recherches : [], biens: lu.biens && typeof lu.biens === "object" ? lu.biens : {} };
}

export async function ecrireClients(env, valeur) {
  const secret = stockage(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const donnees = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cleChiffrement(secret), new TextEncoder().encode(JSON.stringify(valeur)));
  await env.PHOTOS.put(CLE_CLIENTS, new TextEncoder().encode(JSON.stringify({ v: 1, iv: b64(iv), donnees: b64(donnees) })),
    { httpMetadata: { contentType: "application/json" } });
}

// ─── Validation ─────────────────────────────────────────────────

const texte = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const entier = (v) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Des coordonnées : nom, téléphone, e-mail (et adresse). Erreurs en français. */
function coordonnees(brut, { adresse = false, nomRequis = false } = {}) {
  const o = brut && typeof brut === "object" ? brut : {};
  const c = { nom: texte(o.nom, 120), telephone: texte(o.telephone, 40), email: texte(o.email, 120).toLowerCase() };
  if (adresse) c.adresse = String(o.adresse ?? "").split("\n").map((l) => texte(l, 200)).filter(Boolean).join("\n").slice(0, 400);
  // La note de Greg sur le propriétaire (Julien, 19.11.2026), gardée avec ses coordonnées.
  if (adresse) c.note = String(o.note ?? "").trim().slice(0, 2000);
  const erreurs = [];
  if (nomRequis && !c.nom) erreurs.push("Il faut le nom du client.");
  if (c.email && !EMAIL.test(c.email)) erreurs.push("L'adresse e-mail n'est pas valide.");
  if (c.telephone && !/^[+\d][\d\s().\/-]{3,}$/.test(c.telephone)) erreurs.push("Le numéro de téléphone n'est pas valide.");
  return { c, erreurs };
}

/** Les critères d'une recherche, nettoyés. */
export function criteresDe(brut) {
  const o = brut && typeof brut === "object" ? brut : {};
  const erreurs = [];
  const liste = Array.isArray(o.communes) ? o.communes : String(o.communes || "").split(",");
  const c = {
    transaction: ["vente", "location"].includes(o.transaction) ? o.transaction : null,
    communes: [...new Set(liste.map((x) => texte(x, 80)).filter(Boolean))].slice(0, 20),
    types: [...new Set((Array.isArray(o.types) ? o.types : []).filter((t) => FAMILLES[t]))],
    budgetMin: entier(o.budgetMin),
    budgetMax: entier(o.budgetMax),
    devise: ["CHF", "EUR", "AED"].includes(o.devise) ? o.devise : "CHF",
    periode: o.transaction === "location" && ["mois", "semaine", "jour", "an"].includes(o.periode) ? o.periode : null,
    chambres: entier(o.chambres),
    surface: entier(o.surface),
    // Greg, 16.11.2026 : salles de bains, terrain, piscine, vue, mitoyen.
    sdb: entier(o.sdb),
    terrain: entier(o.terrain),
    piscine: o.piscine === true ? true : null,
    vue: ["lac", "mer", "montagne", "degagee"].includes(plat(o.vue)) ? plat(o.vue) : null,
    mitoyen: typeof o.mitoyen === "boolean" ? o.mitoyen : null,
  };
  if (c.transaction === "location" && !c.periode) c.periode = "mois";
  if (c.budgetMin && c.budgetMax && c.budgetMin > c.budgetMax) erreurs.push("Le budget minimum dépasse le maximum.");
  for (const k of ["budgetMin", "budgetMax"]) if (c[k] && c[k] > 1e10) erreurs.push("Le budget est invalide.");
  if (c.chambres && c.chambres > 50) erreurs.push("Le nombre de chambres est invalide.");
  if (c.surface && c.surface > 100000) erreurs.push("La surface est invalide.");
  if (c.sdb && c.sdb > 50) erreurs.push("Le nombre de salles de bains est invalide.");
  if (c.terrain && c.terrain > 10000000) erreurs.push("La surface du terrain est invalide.");
  return { c, erreurs };
}

/** Une recherche complète à partir de l'ancienne (ou rien) et des champs reçus. */
function recherche(avant, corps, session) {
  const erreurs = [];
  const r = avant ? structuredClone(avant) : { id: nouvelId(), courtier: session.courtier, cree: new Date().toISOString() };
  if (!avant || "client" in corps) {
    const { c, erreurs: e } = coordonnees({ ...(avant?.client || {}), ...(corps.client || {}) }, { nomRequis: true });
    r.client = c;
    erreurs.push(...e);
  }
  if (!avant || "criteres" in corps) {
    const { c, erreurs: e } = criteresDe({ ...(avant?.criteres || {}), ...(corps.criteres || {}) });
    r.criteres = c;
    erreurs.push(...e);
  }
  if (!avant || "notes" in corps) r.notes = String(corps.notes ?? "").trim().slice(0, 2000);
  r.modifie = new Date().toISOString();
  return { r, erreurs };
}

const nouvelId = () => "r" + Array.from(crypto.getRandomValues(new Uint8Array(5)), (o) => o.toString(16).padStart(2, "0")).join("");

// ─── La correspondance ──────────────────────────────────────────

const quartier = (a) => (a.details || []).find((d) => d[0] === "Quartier")?.[1] || "";

/** Les biens (non masqués) qui répondent à une recherche, les plus proches d'abord. */
export function biensPour(donnees, criteres) {
  const zones = (criteres.communes || []).map(plat).filter(Boolean);
  const regle = { ...criteres, communes: [] };
  const trouves = [];
  for (const a of donnees.annonces || []) {
    if (zones.length) {
      const lieux = [a.localite, quartier(a)].map(plat).filter(Boolean);
      if (!zones.some((z) => lieux.some((l) => l === z || l.includes(z) || z.includes(l)))) continue;
    }
    const e = ecartBien(a, regle);
    if (e != null) trouves.push({ a, e });
  }
  return trouves.sort((x, y) => x.e - y.e).map((t) => t.a);
}

/** Ce qu'on montre d'un bien trouvé : de quoi le reconnaître et l'ouvrir. */
export function bienTrouve(a) {
  return {
    slug: a.slug, titre: a.titre, localite: a.localite, quartier: quartier(a) || null, categorie: a.categorie, transaction: a.transaction,
    prix: a.prix, ...chiffresPrix(a.prix), reference: a.reference || null, courtier: a.courtier,
    chambres: detailNombre(a, "Chambres"), surface: detailNombre(a, "Surface habitable"),
    enLigne: (a.photos || []).length > 0, offMarket: !!a.prive,
  };
}

const visible = (session, r) => session.role === "admin" || r.courtier === session.courtier;
const resume = (r) => ({ id: r.id, client: { nom: r.client?.nom || "" } });

// ─── Les routes ─────────────────────────────────────────────────

export function relevantDesClients(route) {
  return route === "/clients" || route.startsWith("/clients/") || /^\/annonces\/[a-z0-9-]+\/prive$/.test(route);
}

export async function clientsRoute(request, env, route, config, session, github) {
  try {
    return await routes(request, env, route, config, session, github);
  } catch (e) {
    if (e.statut) return json({ erreur: e.message }, e.statut);
    throw e;
  }
}

async function routes(request, env, route, config, session, github) {
  const methode = request.method;
  const donneesSite = async () => JSON.parse((await lire(config, github)).textes[CHEMIN_DONNEES]);

  if (route === "/clients" && methode === "GET") {
    const [prive, donnees] = await Promise.all([lireClients(env), donneesSite()]);
    const miens = new Set([...donnees.annonces, ...(donnees.masquees || [])].filter((a) => peutModifier(session, a)).map((a) => a.slug));
    return json({
      recherches: prive.recherches.filter((r) => visible(session, r)).map((r) => ({ ...r, biens: biensPour(donnees, r.criteres).slice(0, MAX_BIENS).map((a) => a.slug) })),
      biens: Object.fromEntries(Object.entries(prive.biens).filter(([slug]) => miens.has(slug))),
    });
  }

  if (route === "/clients/recherches" && methode === "POST") {
    const corps = await request.json().catch(() => null);
    if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);
    const { r, erreurs } = recherche(null, corps, session);
    if (erreurs.length) return json({ erreur: erreurs.join(" ") }, 400);
    const prive = await lireClients(env);
    if (prive.recherches.length >= MAX_RECHERCHES) return json({ erreur: `${MAX_RECHERCHES} recherches au plus : supprimez-en.` }, 400);
    prive.recherches.unshift(r);
    await ecrireClients(env, prive);
    return json({ recherche: { ...r, biens: biensPour(await donneesSite(), r.criteres).slice(0, MAX_BIENS).map((a) => a.slug) } }, 201);
  }

  const parId = /^\/clients\/recherches\/(r[0-9a-f]{10})(\/biens)?$/.exec(route);
  if (parId) {
    const [, id, biens] = parId;
    const prive = await lireClients(env);
    const i = prive.recherches.findIndex((r) => r.id === id);
    if (i < 0 || !visible(session, prive.recherches[i])) return json({ erreur: "Recherche introuvable." }, 404);
    if (biens && methode === "GET") {
      const trouves = biensPour(await donneesSite(), prive.recherches[i].criteres);
      return json({ recherche: prive.recherches[i], total: trouves.length, biens: trouves.slice(0, MAX_BIENS).map(bienTrouve) });
    }
    if (!biens && methode === "PUT") {
      const corps = await request.json().catch(() => null);
      if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);
      const { r, erreurs } = recherche(prive.recherches[i], corps, session);
      if (erreurs.length) return json({ erreur: erreurs.join(" ") }, 400);
      prive.recherches[i] = r;
      await ecrireClients(env, prive);
      return json({ recherche: { ...r, biens: biensPour(await donneesSite(), r.criteres).slice(0, MAX_BIENS).map((a) => a.slug) } });
    }
    if (!biens && methode === "DELETE") {
      const [r] = prive.recherches.splice(i, 1);
      await ecrireClients(env, prive);
      return json({ supprimee: id, client: r.client?.nom || "" });
    }
    return json({ erreur: "Introuvable." }, 404);
  }

  const duBien = /^\/annonces\/([a-z0-9-]+)\/prive$/.exec(route);
  if (duBien) {
    const slug = duBien[1];
    const donnees = await donneesSite();
    const annonce = [...donnees.annonces, ...(donnees.masquees || [])].find((a) => a.slug === slug);
    if (!annonce) return json({ erreur: "Annonce introuvable." }, 404);
    if (!peutModifier(session, annonce)) return json({ erreur: "Cette annonce n'est pas la vôtre." }, 403);
    const prive = await lireClients(env);
    const recherches = () => prive.recherches.filter((r) => visible(session, r) && biensPour({ annonces: [annonce] }, r.criteres).length).map(resume);

    if (methode === "GET") {
      const b = prive.biens[slug] || {};
      return json({ slug, proprietaire: b.proprietaire || null, partage: b.partage || { mode: "direct" }, recherches: recherches() });
    }
    if (methode === "PUT") {
      const corps = await request.json().catch(() => null);
      if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);
      const b = { ...(prive.biens[slug] || {}) };
      const erreurs = [];
      if ("proprietaire" in corps) {
        const { c, erreurs: e } = coordonnees({ ...(b.proprietaire || {}), ...(corps.proprietaire || {}) }, { adresse: true });
        erreurs.push(...e);
        b.proprietaire = c;
      }
      if ("partage" in corps) {
        const p = corps.partage && typeof corps.partage === "object" ? corps.partage : {};
        if (!["direct", "partage"].includes(p.mode)) erreurs.push("Il faut dire si le bien est en direct ou partagé.");
        b.partage = p.mode === "partage"
          ? { mode: "partage", agence: texte(p.agence, 120), agent: texte(p.agent, 120), contact: texte(p.contact, 160) }
          : { mode: "direct" };
        if (p.mode === "partage" && !b.partage.agence && !b.partage.agent) erreurs.push("Il faut l'agence ou l'agent avec qui le bien est partagé.");
      }
      if (erreurs.length) return json({ erreur: erreurs.join(" ") }, 400);
      b.modifie = new Date().toISOString();
      prive.biens[slug] = b;
      await ecrireClients(env, prive);
      return json({ slug, proprietaire: b.proprietaire || null, partage: b.partage || { mode: "direct" }, recherches: recherches() });
    }
  }
  return json({ erreur: "Introuvable." }, 404);
}
