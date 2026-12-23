// Les demandes d'information des fiches, reçues par le site lui-même.
//
// Le formulaire « Demande d'information » d'une fiche postait vers
// l'hébergement d'origine du gabarit : rien n'arrivait à Grégory. Depuis le
// 12.11.2026 (Julien : plus aucune trace du gabarit d'origine), il poste ici,
// sur /api/demande, et la demande est rangée dans R2 sous
// « demandes/<jour>/<horodatage>-<hasard>.json ». Le « / » de la clé la tient
// hors de fichier() de _worker.js : une demande n'est jamais servie.
//
// N'est reçue que la demande d'un visiteur admis : entré sur le site avec son
// mot de passe, ou sur la fiche privée dont il a celui-là. Le formulaire n'est
// visible que derrière ces portes ; ce qui arrive d'ailleurs est refusé.
//
// Depuis le 13.11.2026, elle part aussi au courtier du bien sur WhatsApp,
// par Alix (Worker fourseasons-alix, alix/src/demandes.js) : une liaison de
// service du projet Pages, ALIX, vers ce Worker, qui n'a pas d'adresse
// publique. Le site n'attend pas Alix pour répondre au visiteur, et une
// demande qu'Alix n'a pas transmise reste dans R2. Sans la liaison, ou sans
// GESTION_ALIX_CLE, rien ne part.
//
// Importé par _worker.js. Le navigateur envoie en arrière-plan et attend du
// JSON (js/myproperties-site.js) ; sans JavaScript, le formulaire poste et la
// réponse ramène le visiteur sur la page.

import { avisDeDemandePermis, reserverEssai } from "./essais.mjs";
import { socle, versSocle } from "./socle.mjs";
import { CLIENT } from "../site.mjs";

export const CHEMIN_DEMANDE = "/api/demande";

const COURRIEL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export async function recevoirDemande(request, env, { admis, attendre = () => {} }) {
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    return repondre(request, 400, "Requête illisible.");
  }
  const champ = (...noms) => {
    for (const nom of noms) {
      const v = form.get(nom);
      if (v != null) return String(v).trim();
    }
    return "";
  };
  const demande = {
    nom: champ("Nom", "nom"),
    email: champ("Email", "email"),
    telephone: champ("Telephone", "telephone"),
    chemin: champ("chemin"),
    langue: champ("langue") === "en" ? "en" : "fr",
  };
  if (!/^\/[^/\\]/.test(demande.chemin) && demande.chemin !== "/") demande.chemin = "/";

  if (!(await admis(demande.chemin))) return repondre(request, 403, "Accès refusé.");
  if (!demande.nom || demande.nom.length > 120 || demande.email.length > 200 || !COURRIEL.test(demande.email)
      || demande.telephone.length > 40 || demande.chemin.length > 300) {
    return repondre(request, 400, "Champs invalides.");
  }
  if (!env.PHOTOS) return repondre(request, 503, "Le stockage des demandes n'est pas relié.");
  // Cinq demandes par heure et par adresse (gestion/essais.mjs, relecture de sécurité du 23.12.2026) : chacune écrit
  // dans R2 et part à Greg sur WhatsApp, et rien ne les bornait.
  if (!(await reserverEssai(request, env, "demande"))) return repondre(request, 429, "Trop de demandes. Réessayez plus tard.");

  const recue = new Date().toISOString();
  const hasard = Array.from(crypto.getRandomValues(new Uint8Array(4)), (o) => o.toString(16).padStart(2, "0")).join("");
  const cle = `demandes/${recue.slice(0, 10)}/${recue.replace(/[:.]/g, "-")}-${hasard}.json`;
  await env.PHOTOS.put(cle, new TextEncoder().encode(JSON.stringify({ ...demande, recue })),
    { httpMetadata: { contentType: "application/json" } });
  // Au-delà de cent avis par heure, la demande reste rangée (et lisible dans la gestion), sans avis à Greg.
  if ((socle(env) || (env.ALIX && String(env.GESTION_ALIX_CLE || "").length >= 32)) && await avisDeDemandePermis(env)) {
    attendre(transmettre(env, { ...demande, recue, cle }));
  }
  return repondre(request, 201, null, demande.chemin);
}

/** La demande à Alix : au socle MEGGA s'il est réglé (gestion/socle.mjs), sinon à l'ancien Worker, avec la clé
 *  qu'il partage avec la gestion. Elle est déjà rangée dans R2 : un échec ne la perd pas. */
async function transmettre(env, demande) {
  if (socle(env)) {
    try {
      const r = await versSocle(env, "demande", demande);
      if (!r.ok) console.error("demande non transmise au socle", r.status, (await r.text()).slice(0, 200));
    } catch (e) {
      console.error("demande non transmise au socle", e.message);
    }
    return;
  }
  try {
    const r = await env.ALIX.fetch(`https://${CLIENT.alix.service}/demande`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.GESTION_ALIX_CLE}`, "Content-Type": "application/json" },
      body: JSON.stringify(demande),
    });
    if (!r.ok) console.error("demande non transmise à Alix", r.status, (await r.text()).slice(0, 200));
  } catch (e) {
    console.error("demande non transmise à Alix", e.message);
  }
}

function repondre(request, statut, erreur, retour) {
  if ((request.headers.get("Accept") || "").includes("application/json")) {
    return new Response(JSON.stringify(erreur ? { erreur } : { ok: true }), {
      status: statut,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  if (erreur) {
    return new Response(erreur, { status: statut, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return new Response(null, { status: 303, headers: { Location: retour || "/", "Cache-Control": "no-store" } });
}
