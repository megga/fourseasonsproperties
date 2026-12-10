// Alix Four Seasons — l'assistante qui gère les annonces de
// fourseasonsproperties.ch sur WhatsApp, pour Grégory (et Julien).
//
// Son numéro, +1 650 710 7070, est à Four Seasons seul depuis le 14.11.2026
// (le support MEGGA a le sien). Meta envoie ses webhooks à l'application de
// MEGGA, donc au Worker megga-whatsapp (dépôt megga/megga-erp), qui fait
// suivre ici tout ce qui touche ce numéro, par une liaison de service, avec
// le corps et la signature de Meta tels quels. On revérifie
// donc la signature, et on ne garde que les numéros d'ANNONCES_COMPTES.
// Alix Four Seasons répond ensuite elle-même, avec le jeton du numéro.
//
// Ce Worker n'a pas d'adresse publique (workers_dev: false) : seules les
// liaisons de service le joignent, celle de megga-whatsapp (/meta) et celle
// du site, pour les demandes d'information (/demande, cf. demandes.js).
//
// Les partenaires de Greg (partenaires/) : sur un numéro dédié à Four
// Seasons (NUMERO_DEDIE « oui »), tout ce qui y arrive est pour Alix. Greg
// et Julien (ANNONCES_COMPTES) ont tous les droits ; un partenaire du
// registre a sa propre conversation, qui ne sait que chercher ; tout autre
// numéro est un visiteur, qu'Alix accueille et met en relation avec Greg
// (visiteurs/ ; sans la liaison CONVERSATIONS_VISITEURS, le refus poli, une
// fois par jour). Sur le numéro partagé avec le
// support MEGGA (aujourd'hui), seuls Greg et Julien : le reste est au support.
import { anonymiser, compteDe } from "./annonces.js";
import { egal, routeDemande } from "./demandes.js";
import { conversationDe, conversationPartenaireDe, conversationVisiteurDe, registreDe } from "./joindre.js";
import { envoyerTexte, frais, lireEntrants, signatureValide } from "./meta.js";
import { REFUS } from "./partenaires/conversation.js";
import { routeBien } from "./partenaires/reseau.js";
import { routeExport } from "./export.js";
import { ficheDuSite, slugFichier } from "./fiche/site.js";
import { composerFiche } from "./fiche/pdf.js";

/** POST /vocal {numero, texte}, Bearer VOCAL_CLE : seulement vers un numéro d'ANNONCES_COMPTES. */
async function routeVocal(requete, env) {
  if (requete.method !== "POST") return texte("méthode", 405);
  const cle = String(env.VOCAL_CLE || "");
  const donnee = (requete.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (cle.length < 32 || !egal(donnee, cle)) return texte("clé", 401);
  const corps = await requete.json().catch(() => null);
  const numero = String(corps?.numero ?? "").trim();
  const dit = String(corps?.texte ?? "").trim().slice(0, 4000);
  if (!compteDe(env, numero) || !dit) return texte("numéro ou texte", 400);
  return texte(await (await conversationDe(env, numero)).vocal(numero, dit));
}

/**
 * POST /fiche-pdf {slug, compte, langue, version}, Bearer GESTION_ALIX_CLE : le PDF d'une annonce du site,
 * demandé par la gestion (bouton « Télécharger le PDF »), par la liaison de service. Même fiche que celle
 * qu'Alix envoie sur WhatsApp (annonces.js, fiche_pdf). Le compte est celui du courtier qui télécharge, s'il
 * est l'un de ceux d'ANNONCES_COMPTES (ses coordonnées vont sur la version « marque »), sinon le premier.
 */
export async function routeFichePdf(requete, env) {
  if (requete.method !== "POST") return texte("méthode", 405);
  const cle = String(env.GESTION_ALIX_CLE || "");
  const donnee = (requete.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (cle.length < 32 || !egal(donnee, cle)) return texte("clé", 401);
  const corps = await requete.json().catch(() => null);
  const slug = String(corps?.slug ?? "").trim();
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) return texte("slug", 400);
  let comptes = [];
  try {
    comptes = Object.values(JSON.parse(env.ANNONCES_COMPTES || "{}")).map(String);
  } catch {}
  if (!comptes.length || !env.GESTION_URL) return texte("configuration", 503);
  const voulu = String(corps?.compte ?? "").trim().toLowerCase();
  const compte = comptes.find((c) => c.toLowerCase() === voulu) ?? comptes[0];
  const langue = corps?.langue === "en" ? "en" : "fr";
  const version = corps?.version === "anonyme" ? "anonyme" : "marque";
  try {
    const { fiche, photos } = await ficheDuSite(env, compte, slug, { langue });
    if (version === "anonyme") anonymiser(fiche);
    const octets = await composerFiche(fiche, photos, { version });
    const nom = `${slugFichier(fiche.titre)}${langue === "en" ? "-en" : ""}.pdf`;
    return new Response(octets, { status: 200, headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${nom}"` } });
  } catch (e) {
    console.error("fiche-pdf", slug, e.message);
    const absente = /404|introuvable/i.test(e.message);
    return texte(absente ? "introuvable" : "erreur", absente ? 404 : 500);
  }
}

const texte = (t, status = 200) => new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** Un webhook transmis par megga-whatsapp. */
export async function recevoir(requete, env) {
  const url = new URL(requete.url);
  if (url.pathname === "/" && requete.method === "GET") return texte("ok");
  // Une demande d'information du site (liaison de service ALIX du projet Pages).
  if (url.pathname === "/demande") return routeDemande(requete, env);
  // Le PDF d'une annonce, pour le bouton de la gestion (liaison de service ALIX).
  if (url.pathname === "/fiche-pdf") return routeFichePdf(requete, env);
  // Un bien qui entre en ligne, signalé par le site (partenaires/reseau.js).
  if (url.pathname === "/bien") return routeBien(requete, env);
  // Un vocal à faire dire par Alix à Greg ou Julien (conversation.js, vocal), protégé par VOCAL_CLE.
  if (url.pathname === "/vocal") return routeVocal(requete, env);
  // L'export vers le socle de MEGGA (export.js), en lecture seule, protégé par EXPORT_CLE.
  if (url.pathname === "/export") return routeExport(requete, env);
  if (url.pathname !== "/meta") return texte("introuvable", 404);
  if (requete.method !== "POST") return texte("méthode", 405);
  if (!env.META_NUMERO_ID || !env.META_APP_SECRET) return texte("configuration", 503);

  const corps = await requete.text();
  if (!(await signatureValide(corps, requete.headers.get("x-hub-signature-256"), env.META_APP_SECRET))) return texte("signature", 401);
  let evenement;
  try {
    evenement = JSON.parse(corps);
  } catch {
    return texte("corps", 400);
  }

  const dedie = env.NUMERO_DEDIE === "oui" && !!env.PARTENAIRES && !!env.CONVERSATIONS_PARTENAIRES;
  // Sur le numéro partagé, seuls les courtiers de Four Seasons : tout autre numéro reste au support MEGGA.
  const messages = lireEntrants(evenement, env.META_NUMERO_ID).filter((m) => dedie || compteDe(env, m.de));
  if (env.PAUSE === "oui") {
    if (messages.length) console.warn("pause : messages reçus sans réponse", messages.length);
    return texte("reçu");
  }
  let lus = 0;
  for (const m of messages) {
    if (!frais(m)) {
      console.warn("message ancien, sans réponse", m.id);
      continue;
    }
    if (compteDe(env, m.de)) {
      await (await conversationDe(env, m.de)).deposer(m);
      lus++;
      continue;
    }
    const registre = await registreDe(env);
    // Un numéro bloqué par Greg ou Julien : ni lu, ni répondu (bloques.js).
    if (await registre.estBloque(m.de)) {
      console.warn("numéro bloqué, sans réponse", m.id);
      continue;
    }
    if (await registre.partenaire(m.de)) {
      await (await conversationPartenaireDe(env, m.de)).deposer(m);
      lus++;
    } else if (env.CONVERSATIONS_VISITEURS) {
      // Tout autre numéro : un visiteur, qu'Alix accueille (visiteurs/).
      await (await conversationVisiteurDe(env, m.de)).deposer(m);
      lus++;
    } else if (await registre.aRefuser(m.de)) {
      await envoyerTexte(env, m.de, REFUS).catch((e) => console.error("refus", e.message));
    }
  }
  return texte(`reçu ${lus}`);
}
