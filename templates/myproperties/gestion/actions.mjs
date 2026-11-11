// Les routes de la gestion au-delà de la modification d'une annonce :
// consulter, créer, supprimer, ajouter des photos et des documents.
//
// Importé par gestion/serveur.mjs, jamais servi. Mêmes droits que la
// modification : un courtier agit sur ses annonces, un admin sur toutes. Mêmes
// appelants : l'application /gestion/ (cookie) et Alix sur WhatsApp (clé).
//
//   GET    /api/gestion/resume                    la liste courte et les choix possibles
//   GET    /api/gestion/annonces/<slug>           une annonce entière
//   GET    /api/gestion/annonces/<slug>/fiche     ?langue=fr|en → la fiche à mettre en page (PDF d'Alix)
//   POST   /api/gestion/annonces                  {champs} → crée une annonce (sans photo, hors ligne)
//   DELETE /api/gestion/annonces/<slug>           retire l'annonce du site
//   POST   /api/gestion/annonces/<slug>/photos    corps = l'image ; ?legende=&legende_en=
//                                                 ou multipart, un champ « fichier » par photo (25 au plus)
//   POST   /api/gestion/annonces/<slug>/documents corps = le PDF ; ?titre=&titre_en=&nom=
//                                                 ou multipart, un champ « fichier »
//
// Une annonce sans photo n'est pas publiée (myproperties-annonces.py la
// reporte) : sa première photo la met en ligne.

import { CHEMIN_DONNEES, CHEMIN_R2, lire, modifierDepot, versJson } from "./depot.mjs";
import {
  MAX_DOCUMENTS, MAX_PHOTOS, POIDS_DOCUMENT, POIDS_PHOTO,
  ajouterDocument, ajouterPhoto, choix, creerAnnonce, estPdf, listeR2, nomDocument, nomPhoto,
  resumesAnglais, supprimerAnnonce, typePhoto,
} from "./annonces.mjs";
import { annoncePublique, auteurDe, json, peutModifier, provenance } from "./serveur.mjs";
import { ficheDe } from "./fiche.mjs";

const CHEMIN_CHASSIS = "config/myproperties-chassis.json";

const AVEC_R2 = [CHEMIN_DONNEES, CHEMIN_R2];
const FICHIERS_PAR_ENVOI = 25;
const POIDS_ENVOI = 95 * 1024 * 1024; // sous la limite de 100 Mo d'une requête chez Cloudflare

export async function actions(request, env, route, config, session, github) {
  const methode = request.method;

  if (route === "/resume" && methode === "GET") {
    const { textes, shas } = await lire(config, github);
    const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
    return json({
      moi: session,
      sha: shas[CHEMIN_DONNEES],
      choix: choix(donnees),
      // Les coordonnées servent aux fiches PDF qu'Alix compose à partir de photos reçues.
      courtiers: donnees.courtiers.map((c) => ({
        slug: c.slug, nom: c.nom, fonction: c.fonction, email: c.email || "", telephone: c.telephone || "",
        en: { fonction: (c.en || {}).fonction || c.fonction },
      })),
      annonces: donnees.annonces.map(resume),
    });
  }

  if (route === "/annonces" && methode === "POST") {
    const corps = await lireJson(request);
    if (!corps) return json({ erreur: "Requête illisible." }, 400);
    let creee;
    const r = await modifierDepot(config, github, {
      modifier: (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        const { annonce, erreurs } = creerAnnonce(donnees, corps.champs || {}, session);
        if (erreurs) return { statut: 400, erreur: erreurs.join(" ") };
        creee = annonce;
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
          message: `Annonce ${annonce.slug} créée ${provenance(session)}`,
        };
      },
    });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
    return json({ sha: r.sha, annonce: annoncePublique(creee), enLigne: false }, 201);
  }

  const m = route.match(/^\/annonces\/([a-z0-9-]+)(?:\/(photos|documents|fiche))?$/);
  if (!m) return json({ erreur: "Introuvable." }, 404);
  const [, slug, sous] = m;

  if (!sous && methode === "GET") {
    const { textes, shas } = await lire(config, github);
    const annonce = JSON.parse(textes[CHEMIN_DONNEES]).annonces.find((a) => a.slug === slug);
    if (!annonce) return json({ erreur: "Annonce introuvable." }, 404);
    return json({ sha: shas[CHEMIN_DONNEES], annonce: annoncePublique(annonce) });
  }

  if (sous === "fiche" && methode === "GET") {
    const langue = new URL(request.url).searchParams.get("langue") === "en" ? "en" : "fr";
    const { textes } = await lire(config, github, [CHEMIN_DONNEES, CHEMIN_CHASSIS]);
    const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
    const annonce = donnees.annonces.find((a) => a.slug === slug);
    if (!annonce) return json({ erreur: "Annonce introuvable." }, 404);
    const communes = Object.fromEntries(donnees.facettes.filter((f) => f.champ === "localite_slug").map((f) => [f.nom, (f.en || {}).nom || f.nom]));
    // Les coordonnées sont celles du courtier qui demande la fiche.
    const contact = donnees.courtiers.find((c) => c.slug === session.courtier) || null;
    return json({ fiche: ficheDe(annonce, { langue, chassis: JSON.parse(textes[CHEMIN_CHASSIS]), communes, contact }) });
  }

  if (!sous && methode === "DELETE") {
    let titre;
    const r = await modifierDepot(config, github, {
      fichiers: AVEC_R2,
      modifier: (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        const annonce = donnees.annonces.find((a) => a.slug === slug);
        if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
        if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
        titre = annonce.titre;
        const liberes = supprimerAnnonce(donnees, annonce);
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees), [CHEMIN_R2]: listeR2(textes[CHEMIN_R2], [], liberes) },
          message: `Annonce ${slug} retirée du site ${provenance(session)}`,
        };
      },
    });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
    // Les fichiers restent dans R2 : l'annonce se rétablit en annulant le commit.
    return json({ sha: r.sha, supprimee: slug, titre });
  }

  if (sous && methode === "POST") {
    if (!env.PHOTOS) return json({ erreur: "Le stockage des fichiers (R2) n'est pas relié à la gestion." }, 503);
    const photo = sous === "photos";
    const q = new URL(request.url).searchParams;
    const recus = await fichiersRecus(request, q);
    if (recus.erreur) return json({ erreur: recus.erreur }, recus.statut);
    if (!photo && recus.length > 1) return json({ erreur: "Un PDF à la fois." }, 400);
    const max = photo ? POIDS_PHOTO : POIDS_DOCUMENT;
    for (const [i, f] of recus.entries()) {
      const lequel = recus.length > 1 ? ` (fichier ${i + 1})` : "";
      if (!f.octets.length) return json({ erreur: `Fichier vide${lequel}.` }, 400);
      if (f.octets.length > max) return json({ erreur: `Fichier trop lourd${lequel} : ${Math.round(max / 1048576)} Mo au plus.` }, 413);
      f.type = photo ? typePhoto(f.octets) : estPdf(f.octets) ? "application/pdf" : null;
      if (!f.type) return json({ erreur: (photo ? "Ce n'est pas une photo (JPEG, PNG ou WebP)" : "Ce n'est pas un PDF") + lequel + "." }, 415);
    }

    // Les fichiers sont déposés avant l'écriture de la donnée, sous des noms
    // neufs : si l'enregistrement échoue, on les retire.
    const etat = await lire(config, github);
    const avant = JSON.parse(etat.textes[CHEMIN_DONNEES]).annonces.find((a) => a.slug === slug);
    if (!avant) return json({ erreur: "Annonce introuvable." }, 404);
    if (!peutModifier(session, avant)) return json({ erreur: "Cette annonce n'est pas la vôtre." }, 403);
    for (const [i, f] of recus.entries()) {
      f.fichier = photo ? nomPhoto(avant, f.type, i) : nomDocument(avant, f.nom);
      f.cle = photo ? f.fichier : `documents/${f.fichier}`;
    }
    await Promise.all(recus.map((f) => env.PHOTOS.put(f.cle, f.octets, { httpMetadata: { contentType: f.type } })));

    let annonce;
    const r = await modifierDepot(config, github, {
      fichiers: AVEC_R2,
      modifier: (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        annonce = donnees.annonces.find((a) => a.slug === slug);
        if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
        if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
        const n = (photo ? annonce.photos : annonce.documents || []).length;
        if (n + recus.length > (photo ? MAX_PHOTOS : MAX_DOCUMENTS)) {
          return { statut: 400, erreur: `${photo ? MAX_PHOTOS + " photos" : MAX_DOCUMENTS + " documents"} au plus par annonce.` };
        }
        const seul = recus.length === 1;
        for (const f of recus) {
          if (photo) ajouterPhoto(annonce, f.fichier, seul ? q.get("legende") : null, seul ? q.get("legende_en") : null);
          else ajouterDocument(annonce, f.fichier, q.get("titre"), q.get("titre_en"));
        }
        // La première photo publie l'annonce : les comptes des facettes changent.
        resumesAnglais(donnees);
        const quoi = photo ? (recus.length > 1 ? `${recus.length} photos ajoutées` : "Photo ajoutée") : "Document ajouté";
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees), [CHEMIN_R2]: listeR2(textes[CHEMIN_R2], recus.map((f) => f.cle)) },
          message: `${quoi} à l'annonce ${slug} ${provenance(session)}`,
        };
      },
    });
    if (r.erreur) {
      await Promise.all(recus.map((f) => env.PHOTOS.delete(f.cle).catch(() => {})));
      return json({ erreur: r.erreur }, r.statut);
    }
    return json({
      sha: r.sha,
      fichiers: recus.map((f) => (photo ? `/images/${f.fichier}` : `/documents/${f.fichier}`)),
      photos: annonce.photos.length,
      documents: (annonce.documents || []).length,
      enLigne: annonce.photos.length > 0,
      annonce: annoncePublique(annonce),
    }, 201);
  }

  return json({ erreur: "Introuvable." }, 404);
}

/** Une photo du site pour l'application, sous /gestion/images/ : le
 *  déploiement d'abord, puis R2, où vivent les photos de Marbella, de Dubaï
 *  et toutes celles ajoutées depuis la gestion ou par Alix. */
export async function imageGestion(env, requete) {
  const reponse = await env.ASSETS.fetch(requete);
  const nom = decodeURIComponent(new URL(requete.url).pathname.slice("/images/".length));
  if (reponse.status !== 404 || !env.PHOTOS || !nom || nom.includes("/")) return reponse;
  const objet = await env.PHOTOS.get(nom);
  if (!objet) return reponse;
  const entetes = new Headers({ "Cache-Control": "private, max-age=3600" });
  objet.writeHttpMetadata(entetes);
  if (!entetes.has("Content-Type")) entetes.set("Content-Type", "image/jpeg");
  return new Response(objet.body, { headers: entetes });
}

/** Une ligne par annonce : de quoi la reconnaître sans tout charger. */
function resume(a) {
  return {
    slug: a.slug, titre: a.titre, localite: a.localite, adresse: a.adresse, categorie: a.categorie,
    transaction: a.transaction, prix: a.prix, reference: a.reference || null, courtier: a.courtier,
    photos: (a.photos || []).length, documents: (a.documents || []).length,
    enLigne: (a.photos || []).length > 0, offMarket: !!a.prive,
  };
}

/** Les fichiers envoyés : le corps brut (un fichier), ou un formulaire
 *  multipart dont chaque champ « fichier » en porte un. */
async function fichiersRecus(request, q) {
  if (Number(request.headers.get("Content-Length") || 0) > POIDS_ENVOI) {
    return { statut: 413, erreur: "Envoi trop lourd : envoyez les photos en plusieurs fois." };
  }
  if (!(request.headers.get("Content-Type") || "").startsWith("multipart/form-data")) {
    return [{ octets: new Uint8Array(await request.arrayBuffer()), nom: q.get("nom") }];
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    return { statut: 400, erreur: "Envoi illisible." };
  }
  const parts = form.getAll("fichier").filter((f) => f && typeof f === "object");
  if (!parts.length) return { statut: 400, erreur: "Aucun fichier." };
  if (parts.length > FICHIERS_PAR_ENVOI) return { statut: 400, erreur: `${FICHIERS_PAR_ENVOI} fichiers au plus par envoi.` };
  return Promise.all(parts.map(async (f) => ({ octets: new Uint8Array(await f.arrayBuffer()), nom: f.name })));
}

async function lireJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
