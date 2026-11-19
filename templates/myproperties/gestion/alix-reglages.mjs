// Les paramètres d'Alix que Greg règle dans la gestion (nouvelle gestion, lot 8, 19.11.2026).
//
// Alix vit sur la plateforme megga-agents ; sa configuration est la version en service dans l'atelier. Ce que Greg
// change ici s'y pose par-dessus : Alix relit ces réglages avant de répondre, et les applique dès le message suivant
// (packs/immobilier, megga-agents). Un réglage absent laisse celui de la version en service.
//
//   GET /api/gestion/alix/reglages   l'administrateur dans la gestion, ou Alix avec sa clé
//   PUT /api/gestion/alix/reglages   l'administrateur dans la gestion seulement ; {cle: valeur}, null efface
//
// Rangés dans R2, chiffrés (AES-GCM, clé tirée de GESTION_SECRET), comme les clients (clients.mjs). L'accueil des
// visiteurs s'écrit en français ; l'anglais se traduit ici (traduction.mjs), paragraphe par paragraphe.
//
// Importé par gestion/actions.mjs, jamais servi.

import { json } from "./serveur.mjs";

export const CLE_REGLAGES = "acces/alix-reglages.json";
export const relevantDesReglages = (route) => route === "/alix/reglages";

// Les choix permis, et la forme que megga-agents attend (noyau/config.py).
export const CHOIX = {
  voix_modele: ["eleven_v4", "eleven_multilingual_v2"],
  voix_vitesse: [0.8, 0.9, 1, 1.1],
  voix_stabilite: [0.3, 0.5, 0.7, 1],
  modele: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"],
  secours: ["deepseek-v4-pro", "claude-haiku-5-5", null],
  reactions: [true, false],
  humeur: ["complice", "aucune"],
  bonjour: ["07:30", "08:00", "09:00", null],
};
// Comme megga-agents (noyau/config.py, Role.accueil) : de 10 à 1500 caractères par langue, sinon Alix refuserait tout.
const ACCUEIL = [10, 1500];

async function cleChiffrement(secret) {
  const brut = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("alix-reglages:" + secret));
  return crypto.subtle.importKey("raw", brut, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = (octets) => btoa(String.fromCharCode(...new Uint8Array(octets)));
const deb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function stockage(env) {
  const secret = env.GESTION_SECRET || "";
  if (!env.PHOTOS || secret.length < 32) throw Object.assign(new Error("Le stockage privé (R2) n'est pas relié à la gestion."), { statut: 503 });
  return secret;
}

/** Les réglages posés par Greg ({cle: valeur}), déchiffrés ; {} s'il n'y en a aucun. */
export async function lireReglages(env) {
  const secret = stockage(env);
  const objet = await env.PHOTOS.get(CLE_REGLAGES);
  if (!objet) return {};
  const { iv, donnees } = JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer()));
  const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deb64(iv) }, await cleChiffrement(secret), deb64(donnees));
  const lu = JSON.parse(new TextDecoder().decode(clair));
  return lu && typeof lu === "object" && !Array.isArray(lu) ? lu : {};
}

async function ecrireReglages(env, valeur) {
  const secret = stockage(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const donnees = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cleChiffrement(secret), new TextEncoder().encode(JSON.stringify(valeur)));
  await env.PHOTOS.put(CLE_REGLAGES, new TextEncoder().encode(JSON.stringify({ v: 1, iv: b64(iv), donnees: b64(donnees) })),
    { httpMetadata: { contentType: "application/json" } });
}

const paragraphes = (t) => String(t ?? "").replace(/\r/g, "").split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);

/**
 * Applique un changement reçu aux réglages, en place. Rend les erreurs. `traduire` (traduction.mjs) fait l'anglais
 * de l'accueil ; null efface un réglage (Alix reprend celui de sa version).
 */
export async function changerReglages(reglages, corps, env, traduire) {
  const erreurs = [];
  for (const [cle, valeur] of Object.entries(corps)) {
    if (cle === "accueil") {
      if (valeur === null) { delete reglages.accueil; continue; }
      const fr = paragraphes(valeur);
      const long = (l) => l.join("\n\n").length >= ACCUEIL[0] && l.join("\n\n").length <= ACCUEIL[1];
      if (!long(fr)) { erreurs.push(`L'accueil fait ${ACCUEIL[0]} à ${ACCUEIL[1]} caractères.`); continue; }
      let en;
      try {
        en = (await traduire(env, { description: fr })).description;
      } catch (e) {
        erreurs.push(/non réglée/.test(e.message) ? "La traduction en anglais n'est pas réglée sur ce site : prévenez Julien." : "La traduction en anglais n'a pas abouti. Réessayez dans un instant.");
        continue;
      }
      if (!long(en)) { erreurs.push("La traduction anglaise de l'accueil est trop longue : raccourcissez-le."); continue; }
      reglages.accueil = { fr: fr.join("\n\n"), en: en.join("\n\n") };
      continue;
    }
    if (!(cle in CHOIX)) { erreurs.push(`Réglage inconnu : ${cle}.`); continue; }
    if (valeur === null && !CHOIX[cle].includes(null)) { delete reglages[cle]; continue; }
    if (!CHOIX[cle].includes(valeur)) { erreurs.push(`Valeur refusée pour ${cle}.`); continue; }
    reglages[cle] = valeur;
  }
  return erreurs;
}

export async function reglagesRoute(request, env, session, traduire) {
  try {
    const admin = session.role === "admin";
    if (request.method === "GET") {
      if (!admin) return json({ erreur: "Réservé à l'administrateur de l'agence." }, 403);
      return json({ reglages: await lireReglages(env), choix: CHOIX });
    }
    if (request.method === "PUT") {
      if (!admin || session.via === "alix") return json({ erreur: "Seul un administrateur change les paramètres d'Alix, dans la gestion." }, 403);
      const corps = await request.json().catch(() => null);
      if (!corps || typeof corps !== "object" || Array.isArray(corps)) return json({ erreur: "Requête illisible." }, 400);
      const reglages = await lireReglages(env);
      const erreurs = await changerReglages(reglages, corps, env, traduire);
      if (erreurs.length) return json({ erreur: erreurs.join(" ") }, 400);
      reglages.modifie = new Date().toISOString();
      await ecrireReglages(env, reglages);
      return json({ reglages });
    }
    return json({ erreur: "Introuvable." }, 404);
  } catch (e) {
    if (e.statut) return json({ erreur: e.message }, e.statut);
    throw e;
  }
}
