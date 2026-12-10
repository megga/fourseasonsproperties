// Retirer un document public d'une annonce (nouvelle gestion, 19.11.2026) : l'ajout existait, pas le retrait. Le
// renommer (Greg, 10.12.2026).
//
//   DELETE /api/gestion/annonces/<slug>/documents   {numero} (1 = le premier)
//   PUT    /api/gestion/annonces/<slug>/documents   {numero, titre} → {sha, annonce} ; le titre anglais est retraduit
//
// Le fichier retiré sort de l'annonce, de sa traduction (en.documents) et de config/myproperties-photos-r2.txt ;
// depuis le 10.12.2026, il s'efface aussi de R2 après le commit, sauf s'il sert encore à une autre annonce.
//
// Importé par gestion/actions.mjs, jamais servi.

import { CHEMIN_DONNEES, CHEMIN_R2, modifierDepot, versJson } from "./depot.mjs";
import { listeR2, trouverAnnonce } from "./annonces.mjs";
import { titreAnglais } from "./pieces.mjs";
import { annoncePublique, auteurDe, json, peutModifier, provenance } from "./serveur.mjs";

/** Retire le document n (1 = le premier), en place. Rend son fichier, ou null. */
export function retirerDocument(annonce, numero) {
  const docs = annonce.documents || [];
  const i = Number(numero) - 1;
  if (!Number.isInteger(i) || i < 0 || i >= docs.length) return null;
  const [[fichier]] = docs.splice(i, 1);
  if (Array.isArray(annonce.en?.documents)) annonce.en.documents.splice(i, 1);
  return fichier;
}

export async function retirerDocumentRoute(request, env, slug, config, session, github) {
  const corps = await request.json().catch(() => null);
  if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);
  let annonce, fichier, employe;
  const r = await modifierDepot(config, github, {
    fichiers: [CHEMIN_DONNEES, CHEMIN_R2],
    modifier: (textes) => {
      const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
      ({ annonce } = trouverAnnonce(donnees, slug));
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
      fichier = retirerDocument(annonce, corps.numero);
      if (!fichier) return { statut: 400, erreur: "Pas de PDF à ce numéro." };
      // Un même PDF partagé par une autre annonce reste dans la liste R2.
      employe = [...donnees.annonces, ...(donnees.masquees || [])].some((a) => (a.documents || []).some(([f]) => f === fichier));
      return {
        auteur: auteurDe(donnees, session),
        fichiers: { [CHEMIN_DONNEES]: versJson(donnees), ...(employe ? {} : { [CHEMIN_R2]: listeR2(textes[CHEMIN_R2], [], [`documents/${fichier}`]) }) },
        message: `PDF retiré de l'annonce ${slug} ${provenance(session)}`,
      };
    },
  });
  if (r.erreur) return json({ erreur: r.erreur }, r.statut);
  // Le lien public ne répond plus : l'objet s'efface, s'il ne sert plus à personne.
  if (!employe && env.PHOTOS) await env.PHOTOS.delete(`documents/${fichier}`).catch((e) => console.error("document non effacé", slug, e.message));
  return json({ sha: r.sha, annonce: annoncePublique(annonce) });
}

/** Renomme un document public : le titre français reçu, l'anglais retraduit comme les légendes des photos. Un titre
 *  anglais donné (titreEn, la fiche bilingue, 10.12.2026) est pris tel quel ; l'un ou l'autre peut venir seul. */
export async function renommerDocumentRoute(request, env, slug, config, session, github, traduire) {
  const corps = await request.json().catch(() => null);
  if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);
  const nettoyer = (v) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 120).trim();
  const titre = corps.titre == null ? null : nettoyer(corps.titre);
  const titreEn = corps.titreEn == null ? null : nettoyer(corps.titreEn);
  if (titre === "" || titreEn === "" || (titre == null && titreEn == null)) return json({ erreur: "Il faut un titre." }, 400);
  const i = Number(corps.numero) - 1;
  let annonce, masquee, sansChangement = false;
  try {
    const r = await modifierDepot(config, github, {
      fichiers: [CHEMIN_DONNEES],
      modifier: async (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        ({ annonce, masquee } = trouverAnnonce(donnees, slug));
        if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
        if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
        const docs = annonce.documents || [];
        if (!Number.isInteger(i) || i < 0 || i >= docs.length) return { statut: 400, erreur: "Pas de document à ce numéro." };
        const enAvant = (annonce.en?.documents || [])[i] ?? docs[i][1];
        const frChange = titre != null && docs[i][1] !== titre;
        if (!frChange && (titreEn == null || titreEn === enAvant)) {
          sansChangement = true;
          return { statut: 200, erreur: "rien" };
        }
        const anglais = titreEn ?? (await titreAnglais(env, titre, traduire));
        if (frChange) docs[i][1] = titre;
        annonce.en = annonce.en || {};
        annonce.en.documents = docs.map(([, t], j) => (annonce.en.documents || [])[j] ?? t);
        annonce.en.documents[i] = anglais;
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
          message: `Document renommé sur l'annonce ${slug} ${provenance(session)}`,
        };
      },
    });
    const vue = () => ({ ...annoncePublique(annonce), ...(masquee ? { masquee: true } : {}) });
    if (sansChangement) return json({ annonce: vue() });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
    return json({ sha: r.sha, annonce: vue() });
  } catch (e) {
    if (e.statut) return json({ erreur: e.message }, e.statut);
    throw e;
  }
}
