// Les routes de la gestion au-delà de la modification d'une annonce :
// consulter, créer, supprimer, ajouter des photos et des documents.
//
// Importé par gestion/serveur.mjs, jamais servi. Mêmes droits que la
// modification : un courtier agit sur ses annonces, un admin sur toutes. Mêmes
// appelants : l'application /gestion/ (cookie) et Alix sur WhatsApp (clé).
//
//   GET    /api/gestion/resume                    la liste courte et les choix possibles
//   GET    /api/gestion/vitrine                   les biens du courtier pour ses partenaires, sans
//                                                 prix ni adresse ; une fourchette de prix par commune
//                                                 et type, dès 3 biens, jamais le prix d'un bien
//                                                 (gestion/vitrine.mjs)
//   POST   /api/gestion/vitrine/correspondances   {parmi, recherches} → les recherches gardées
//                                                 par Alix auxquelles un bien répond
//
// Un bien qui reçoit sa première photo entre en ligne : le site le signale à
// Alix (liaison ALIX, POST /bien), qui dit à Greg quels partenaires avaient
// un client pour lui (gestion/vitrine.mjs, signalerBien).
//   GET    /api/gestion/annonces/<slug>           une annonce entière
//   GET    /api/gestion/fiches                    {fiches: [{slug, titre, localite, reference, vignette, brouillon, alix}]} :
//                                                 l'écran « Fiches PDF », les biens ajoutés en dernier d'abord, masqués
//                                                 compris, sans les archivés ni les fiches supprimées
//   GET    /api/gestion/annonces/<slug>/fiche     ?langue=fr|en → {fiche, sha, enregistree, alix, brouillon, vide, langueTexte} :
//                                                 la fiche à mettre en page (PDF d'Alix), l'enregistrée si elle l'a été
//                                                 (gestion/fiche.mjs) ; &source=site, celle que l'annonce donne
//   PUT    /api/gestion/annonces/<slug>/fiche     {langue, sha, fiche} → enregistre la fiche dans cette langue, sous
//                                                 `fiche` de l'annonce, sans toucher à la description du site ; un champ
//                                                 égal à l'annonce n'est pas rangé, il la suit
//   DELETE /api/gestion/annonces/<slug>/fiche     {sha} → supprime la fiche (les deux langues), l'annonce reste : {sha}
//   POST   /api/gestion/annonces/<slug>/fiche/remettre {sha} → la fiche supprimée, remise telle qu'avant : {sha}
//   POST   /api/gestion/annonces/<slug>/fiche/apercu   {langue, version, fiche} → {pages, hauteur_utile, carte} : le
//                                                 brouillon composé sur le socle MEGGA, sans rien écrire
//   POST   /api/gestion/annonces/<slug>/fiche/traduire {de, fiche} → {fiche} : le brouillon dans l'autre langue, sans
//                                                 rien écrire
//   GET    /api/gestion/annonces/<slug>/pdf       ?langue=fr|en&version=marque|anonyme → le PDF lui-même, à télécharger (composé par Alix sur le socle MEGGA)
//   POST   /api/gestion/annonces                  {champs} → crée une annonce (sans photo, hors ligne) ; champs.fiche
//                                                 true (« Nouvelle fiche ») : sa fiche naît dans la langue du texte
//   PUT    /api/gestion/annonces/<slug>/visibilite {masquee} → masque l'annonce du site, ou l'affiche ;
//                                                 {archivee} → l'archive (vendue, retirée) ou la sort des archives
//                                                 (ecrireVisibilite, que l'annulation d'un geste d'Alix emploie aussi ;
//                                                 fait par Alix pendant un tour du panneau, le geste est noté dans
//                                                 alix_actions, gestion/alix-actions.mjs)
//   DELETE /api/gestion/annonces/<slug>           efface le bien pour de bon, affiché, masqué ou archivé : la donnée,
//                                                 ses fichiers dans R2, son propriétaire, ses pièces internes et ses
//                                                 mots de passe
//   POST   /api/gestion/annonces/<slug>/photos    corps = l'image ; ?legende=&legende_en=
//                                                 ou multipart, un champ « fichier » par photo (25 au plus),
//                                                 et un champ « legende » par photo, dans le même ordre
//   PUT    /api/gestion/annonces/<slug>/photos    {avant, photos} → ordre, couverture, retrait (gestion/photos.mjs)
//   POST   /api/gestion/annonces/<slug>/documents corps = le PDF ; ?titre=&titre_en=&nom=
//                                                 ou multipart, un champ « fichier » (PDF publics, Alix)
//   PUT    /api/gestion/annonces/<slug>/documents {numero, titre} → renomme un document public ;
//                                                 DELETE {numero} → le retire (gestion/documents.mjs)
//   …/annonces/<slug>/pieces, …/documents/<n>/interne  les pièces internes d'un bien, tout type, et le passage
//                                                 d'un document du site à l'interne et retour (gestion/pieces.mjs)
//   POST   /api/gestion/annonces/<slug>/videos    {fichier | lien, titre, titre_en} ; DELETE {numero} (gestion/videos.mjs)
//   …/annonces/<slug>/videos/envoi                une vidéo envoyée en parties depuis la gestion, 2 Go au plus (gestion/videos.mjs)
//   GET    /api/gestion/acces                     les mots de passe (site, biens, portes, cadenas), pour les copier ;
//                                                 « reserves » : les biens bloqués pour au moins une personne et
//                                                 ouverts par leur mot de passe (gestion/personnes.mjs, Greg, 09.12.2026)
//   PUT    /api/gestion/acces/site                {motDePasse} → le mot de passe d'entrée du site (admin)
//   PUT    /api/gestion/acces/porte/<site>        {actif, motDePasse} → fermé sous mot de passe ou ouvert (admin) :
//                                                 dubai, marbella, et geneve (le site principal, sous celui du site)
//   PUT    /api/gestion/acces/cadenas             {motDePasse} → celui du cadenas des annonces (admin, gestion/cadenas.mjs)
//   PUT    /api/gestion/acces/verrou/<site>       {actif} → les fiches de tout le site verrouillées, chacune sous son
//                                                 propre mot de passe, ou libres (admin, gestion ou Alix ; Greg, 22.11.2026)
//   PUT    /api/gestion/annonces/<slug>/cle       {motDePasse} → le mot de passe propre au bien, sous le verrou de son site
//   GET    /api/gestion/annonces/<slug>/acces     {prive, motDePasse, verrou: {actif, motDePasse}} : les mots de passe du bien
//   PUT    /api/gestion/annonces/<slug>/acces     {prive, motDePasse} → bien privé ou public, son mot de passe
//   …/clients, …/annonces/<slug>/prive            recherches des clients, propriétaire et partage (gestion/clients.mjs)
//   …/personnes                                   les accès nominatifs aux trois sites (gestion/personnes.mjs)
//   …/partenaires                                 le carnet des partenaires de Greg (gestion/partenaires.mjs)
//   …/notes                                       l'espace Notes de Greg (gestion/notes.mjs)
//
// Les mots de passe : Alix lit celui d'un bien privé, pour le courtier du bien
// ou un admin, afin de le joindre au message à transférer à un client ; depuis
// le 12.11.2026, elle en écrit aussi (verrouiller un bien, en changer le mot
// de passe, changer celui du site pour un admin), mais ne relit jamais la
// liste ni celui du site. Ils sont rangés chiffrés
// dans R2 (gestion/acces.mjs) et prennent effet tout de suite ; seul le
// passage d'un bien en privé ou en public refait le site.
//
// Une annonce sans photo n'est pas publiée (myproperties-annonces.py la
// reporte) : sa première photo la met en ligne.

import { CHEMIN_DONNEES, CHEMIN_R2, lire, modifierDepot, versJson } from "./depot.mjs";
import {
  MAX_DOCUMENTS, MAX_PHOTOS, POIDS_DOCUMENT, POIDS_PHOTO,
  ajouterDocument, ajouterPhoto, choix, creerAnnonce, estPdf, listeR2, nomDocument, nomPhoto,
  archiverAnnonce, masquerAnnonce, resumesAnglais, sAffiche, supprimerAnnonce, surLeSite, trouverAnnonce, typeDuFichier, typePhoto,
} from "./annonces.mjs";
import { annoncePublique, auteurDe, json, peutModifier, provenance, tropDeBlocs } from "./serveur.mjs";
import { CHAMPS_FICHE, erreurFiche, ficheARanger, ficheDe, ficheLue, listesJointes, tropPourLaFiche } from "./fiche.mjs";
import {
  PORTES, SITE_PRINCIPAL, VERROUS, cleAccesDe, completerBiens, completerVerrou, ecrireAcces, ecrireOuverture, ecrirePorte, ecrireVerrou,
  erreurMotDePasse, lireAcces, lireOuverture, lireVerrou, oublierMotsDePasse, siteDe,
} from "./acces.mjs";
import { legendesRoute, rangerRoute } from "./photos.mjs";
import { renommerDocumentRoute, retirerDocumentRoute } from "./documents.mjs";
import { piecesRoute, relevantDesPieces } from "./pieces.mjs";
import { slugActuel } from "./renommes.mjs";
import { traduire } from "./traduction.mjs";
import { envoiVideoRoute, typeDeVideo, videosRoute } from "./videos.mjs";
import { chiffresPrix, correspondancesRoute, detailNombre, signalerBien, vitrineRoute } from "./vitrine.mjs";
import { clientsRoute, oublierProprietaire, relevantDesClients } from "./clients.mjs";
import { partenairesRoute, relevantDesPartenaires } from "./partenaires.mjs";
import { notesRoute, relevantDesNotes } from "./notes.mjs";
import { detacher } from "./notes-d1.mjs";
import { ecrireCaches } from "./cadenas.mjs";
import { alixRoute, relevantDAlix } from "./alix.mjs";
import { noterAction, oublierActions, visibiliteDe } from "./alix-actions.mjs";
import { dicteeRoute, relevantDeLaDictee } from "./dictee.mjs";
import { etatCommun, etatDe, lirePersonnes, ouvreParMotDePasse, personnesRoute, regleDuBien, relevantDesPersonnes, retablirCommun } from "./personnes.mjs";
import { reglagesRoute, relevantDesReglages } from "./alix-reglages.mjs";
import { completerCreation, ecrireOrigine, garder, messageTraduction, passagesDe, retraduire, traduireFiche } from "./traduction.mjs";
import { socle } from "./socle.mjs";

const CHEMIN_CHASSIS = "config/myproperties-chassis.json";
// Les pages et les articles du site montrent parfois une photo d'un bien : elle survit au bien.
const CHEMINS_PAGES = ["config/myproperties-pages.json", "config/myproperties-articles.json"];
// Les sites aussi, hors des fiches (scripts/myproperties-site-marbella.py, DESTINATIONS) : l'affiche de l'accueil de
// Marbella et le fond de la porte de Dubaï sont des photos de biens. Elles survivent à leur bien ; un test vérifie que
// cette liste suit le script.
export const FICHIERS_DES_SITES = ["marbella-villa-sienna-01.jpg", "dubai-op-price-burj-khalifa-view-elegant-2br-01.jpg"];

const AVEC_R2 = [CHEMIN_DONNEES, CHEMIN_R2];
const FICHIERS_PAR_ENVOI = 25;
const POIDS_ENVOI = 95 * 1024 * 1024; // sous la limite de 100 Mo d'une requête chez Cloudflare

/** Le mot de passe commun d'un site rétabli, après qu'on lui a donné un mot de passe neuf ou qu'on l'a fermé : jamais
 *  avant, sinon un échec de l'écriture suivante rétablirait l'ancien. Le geste ne dépend pas de acces/personnes.json :
 *  illisible, ou changé au même instant, le mot de passe commun reste coupé (noté dans les journaux) et Réglages le
 *  montre « Coupé ». Sans R2 (essais locaux), rien à rétablir. */
async function rouvrirCommun(env, site) {
  if (!env.PHOTOS) return;
  try {
    await retablirCommun(env, site);
  } catch (e) {
    console.error("mot de passe commun non rétabli", site, e.message);
  }
}

export async function actions(request, env, route, config, session, github, attendre = () => {}) {
  const methode = request.method;
  // Un bien renommé (gestion/renommes.mjs) : appelé sous son ancien slug (Alix, une gestion restée ouverte), il répond
  // sous le nouveau.
  route = route.replace(/^\/annonces\/([a-z0-9-]+)(?=\/|$)/, (tout, slug) => `/annonces/${slugActuel(slug)}`);

  // Les recherches des clients, le propriétaire et le partage d'un bien : privés, chiffrés dans R2 (gestion/clients.mjs).
  if (relevantDesClients(route)) return clientsRoute(request, env, route, config, session, github, attendre);
  // Les documents internes d'un bien, de tout type, rangés dans le même coffre (gestion/pieces.mjs, Greg, 10.12.2026).
  if (relevantDesPieces(route)) return piecesRoute(request, env, route, config, session, github, traduire);
  // Les partenaires de Greg, à part des clients : dans la même base D1 que les recherches (gestion/partenaires.mjs).
  if (relevantDesPartenaires(route)) return partenairesRoute(request, env, route, session);
  // Les notes de Greg, dans la même base D1 (gestion/notes.mjs).
  if (relevantDesNotes(route)) return notesRoute(request, env, route, config, session, github, attendre);
  // Le journal des conversations d'Alix, lu sur le socle MEGGA (gestion/alix.mjs).
  if (relevantDAlix(route)) return alixRoute(request, env, route, session, fetch, { config, github });
  // La dictée en direct : la session et la remise au propre, par le socle MEGGA (gestion/dictee.mjs).
  if (relevantDeLaDictee(route)) return dicteeRoute(request, env, route, config, session, github, fetch, attendre);
  // Les paramètres d'Alix que Greg règle dans la gestion ; Alix les relit avant de répondre (gestion/alix-reglages.mjs).
  if (relevantDesReglages(route)) return reglagesRoute(request, env, session, traduire);
  // Les accès nominatifs aux sites, un identifiant et un mot de passe par personne (Greg, 06.12.2026).
  // Un bien ouvert à une personne par son mot de passe en reçoit un ici : personnes.mjs ne lit pas les annonces.
  if (relevantDesPersonnes(route)) {
    return personnesRoute(request, env, route, session, json, {
      attendre,
      assurerMotsDePasse: async (p) => {
        const { textes } = await lire(config, github);
        const tous = tousLesBiens(JSON.parse(textes[CHEMIN_DONNEES]));
        await completerReserves(env, tous, biensReserves({ p }, tous), await lireAcces(env));
      },
    });
  }

  if (route === "/acces" || route === "/acces/site" || route === "/acces/cadenas" || /^\/acces\/(?:porte|verrou)\/[a-z]+$/.test(route) || /^\/annonces\/[a-z0-9-]+\/(?:acces|cle)$/.test(route)) {
    return accesRoute(request, env, route, config, session, github);
  }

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
      // Les masquées aussi, marquées : Alix peut les afficher de nouveau.
      annonces: [...donnees.annonces.map(resume), ...(donnees.masquees || []).map((a) => ({ ...resume(a), masquee: true, ...(a.archivee ? { archivee: true } : {}) }))],
    });
  }

  if (route === "/vitrine" && methode === "GET") return vitrineRoute(request, config, session, github);
  if (route === "/vitrine/correspondances" && methode === "POST") return correspondancesRoute(request, config, session, github);

  // L'écran « Fiches PDF » (étape 5 du plan de la fiche PDF) : une ligne par bien, comme le Portefeuille (app/vues.js,
  // portee et le tri « recent ») : les masqués y sont, les archivés non ; les derniers ajoutés d'abord, puis la place
  // dans la donnée. Une fiche supprimée n'y est plus, son annonce reste.
  if (route === "/fiches" && methode === "GET") {
    const { textes } = await lire(config, github);
    const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
    const biens = [...donnees.annonces.map((a, i) => ({ a, ordre: i })), ...(donnees.masquees || []).map((a, j, t) => ({ a, ordre: j - t.length }))]
      .filter(({ a }) => !a.archivee && !ficheSupprimee(a))
      .sort((x, y) => (y.a.ajoutee || "").localeCompare(x.a.ajoutee || "") || y.ordre - x.ordre);
    return json({ fiches: biens.map(({ a }) => ligneFiche(a)) });
  }

  if (route === "/annonces" && methode === "POST") {
    const corps = await lireJson(request);
    if (!corps) return json({ erreur: "Requête illisible." }, 400);
    // Un bien créé privé : son mot de passe d'abord, sans quoi il serait
    // créé fermé sans clé.
    const champs = corps.champs || {};
    const privee = champs.prive === true && session.via !== "alix";
    if (privee) {
      const faute = erreurMotDePasse(champs.motDePasse);
      if (faute) return json({ erreur: faute }, 400);
    }
    let creee;
    let commune = null;
    const r = await modifierDepot(config, github, {
      modifier: async (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        // L'autre langue se traduit ici (traduction.mjs) : l'anglais du français, ou le français de l'anglais quand
        // l'annonce naît en anglais (langueOrigine "en"). Ce que donne Alix en `en` reste tel quel.
        const trop = tropDeBlocs(champs);
        if (trop) return { statut: 400, erreur: trop };
        const anglais = await completerCreation(env, champs);
        if (anglais.erreur) return { statut: anglais.statut, erreur: anglais.erreur };
        const { annonce, erreurs, communeCreee } = creerAnnonce(donnees, champs, session);
        if (erreurs) return { statut: 400, erreur: erreurs.join(" ") };
        if (anglais.langue === "en") annonce.langueOrigine = "en";
        const { main } = anglais;
        ecrireOrigine(annonce, {
          titre: main.titre ? "main" : "auto",
          accroche: main.accroche ? "main" : "auto",
          description: annonce.description.map(() => (main.description ? "main" : "auto")),
        }, { description: [] });
        if (privee) {
          annonce.prive = true;
          annonce.cle_acces = cleAccesDe(annonce.slug);
        }
        // « Nouvelle fiche » (étape 5) : la fiche naît dans la langue du texte, jamais enregistrée ; l'onglet de l'autre
        // langue reste vide jusqu'à « Traduire » (GET …/fiche, vide).
        if (champs.fiche === true) annonce.fiche = { langueTexte: anglais.langue, ...(session.via === "alix" ? { alix: true } : {}) };
        creee = annonce;
        commune = communeCreee || null;
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
          message: `Annonce ${annonce.slug} créée ${provenance(session)}${communeCreee ? `, commune nouvelle : ${communeCreee}` : ""}`,
        };
      },
    });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
    if (privee) {
      const acces = await lireAcces(env);
      await ecrireAcces(env, { ...acces, biens: { ...acces.biens, [creee.slug]: champs.motDePasse } });
    }
    return json({ sha: r.sha, annonce: annoncePublique(creee), enLigne: false, ...(commune ? { communeCreee: commune } : {}) }, 201);
  }

  const m = route.match(/^\/annonces\/([a-z0-9-]+)(?:\/(photos|documents|videos|videos\/envoi|videos\/envoi\/fin|fiche|fiche\/apercu|fiche\/traduire|fiche\/remettre|pdf|visibilite|legendes|traduire|garder))?$/);
  if (!m) return json({ erreur: "Introuvable." }, 404);
  const [, slug, sous] = m;

  if (!sous && methode === "GET") {
    const { textes, shas } = await lire(config, github);
    const { annonce, masquee } = trouverAnnonce(JSON.parse(textes[CHEMIN_DONNEES]), slug);
    if (!annonce) return json({ erreur: "Annonce introuvable." }, 404);
    return json({ sha: shas[CHEMIN_DONNEES], annonce: { ...annoncePublique(annonce), ...(masquee ? { masquee: true } : {}) } });
  }

  if (sous === "fiche" && methode === "GET") {
    const q = new URL(request.url).searchParams;
    const langue = q.get("langue") === "en" ? "en" : "fr";
    const { textes, shas } = await lire(config, github, [CHEMIN_DONNEES, CHEMIN_CHASSIS]);
    const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
    // Masquée ou archivée aussi : la gestion en télécharge le PDF (Greg, 10.12.2026).
    const { annonce } = trouverAnnonce(donnees, slug);
    if (!annonce) return json({ erreur: "Annonce introuvable." }, 404);
    // ?source=site : la fiche que l'annonce donne, sans ce qui est rangé (« Reprendre la fiche du site ») ; l'écran la
    // met dans son brouillon et Greg l'enregistre.
    return json({ ...vueFiche(donnees, annonce, langue, textes[CHEMIN_CHASSIS], session, q.get("source") === "site"), sha: shas[CHEMIN_DONNEES] });
  }

  // La fiche enregistrée dans une langue (plan de la fiche PDF, étape 2) : elle seule change, jamais la description
  // du site ni un autre champ. Le même verrou que la modification d'une annonce : rien n'est écrit si la donnée a
  // changé depuis la lecture (409).
  if (sous === "fiche" && methode === "PUT") {
    const lu = await lireJsonBorne(request);
    if (lu.statut) return json({ erreur: lu.erreur }, lu.statut);
    const { corps } = lu;
    if (!corps) return json({ erreur: "Requête illisible." }, 400);
    if (!corps.sha) return json({ erreur: "Il manque la version de la donnée (sha)." }, 400);
    const langue = corps.langue;
    if (langue !== "fr" && langue !== "en") return json({ erreur: "La langue de la fiche est fr ou en." }, 400);
    let vue, sansChangement = false;
    const r = await modifierDepot(config, github, {
      fichiers: [CHEMIN_DONNEES, CHEMIN_CHASSIS],
      attendu: corps.sha,
      modifier: (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        const { annonce } = trouverAnnonce(donnees, slug);
        if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
        if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
        const base = vueFiche(donnees, annonce, langue, textes[CHEMIN_CHASSIS], session, true).fiche;
        const faute = erreurFiche(corps.fiche, base.photos);
        if (faute) return { statut: 400, erreur: faute };
        // Seuls les champs changés par rapport à l'annonce se rangent ; les autres la suivent (règle 1), les puces qui se
        // suivent en une liste (règle 3). Les photos de l'annonce à l'enregistrement, prises ici, jamais du client : à la
        // lecture, elles disent lesquelles ont été ajoutées depuis (gestion/fiche.mjs, ficheLue).
        const rangee = ficheARanger(corps.fiche, base);
        // Les plafonds du compositeur, sur la fiche telle qu'elle se lira.
        const trop = tropPourLaFiche(ficheLue(base, rangee));
        if (trop) return { statut: 400, erreur: trop };
        // Une fiche supprimée renaît avec cette seule langue. `alix` et `langueTexte` restent tels quels : `alix` ne se
        // pose qu'à la création par Alix (POST /annonces, fiche: true ; décision de Julien du 17.12.2026), jamais ici.
        const { supprimee, ...vivante } = annonce.fiche || {};
        const neuve = { ...vivante, [langue]: rangee };
        if (JSON.stringify(annonce.fiche) === JSON.stringify(neuve)) {
          // La même fiche : pas de commit, qui referait les trois sites pour rien.
          sansChangement = true;
          vue = vueFiche(donnees, annonce, langue, textes[CHEMIN_CHASSIS], session);
          return { statut: 200, erreur: "rien" };
        }
        annonce.fiche = neuve;
        vue = vueFiche(donnees, annonce, langue, textes[CHEMIN_CHASSIS], session);
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
          message: `Fiche ${langue === "en" ? "anglaise" : "française"} de l'annonce ${slug} enregistrée ${provenance(session)}`,
        };
      },
    });
    if (sansChangement) return json({ sha: corps.sha, ...vue });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
    return json({ sha: r.sha, ...vue });
  }

  // Supprimer la fiche d'un bien, puis la remettre (Annuler du toast) : l'annonce du site ne bouge pas.
  if ((sous === "fiche" && methode === "DELETE") || (sous === "fiche/remettre" && methode === "POST")) {
    return supprimerFicheRoute(request, slug, sous === "fiche/remettre", config, session, github);
  }
  if (sous === "fiche/apercu" && methode === "POST") return apercuFicheRoute(request, env, slug, config, session, github);
  if (sous === "fiche/traduire" && methode === "POST") return traduireFicheRoute(request, env, slug, config, session, github);

  // Le PDF de l'annonce, à télécharger : Alix le compose sur le socle MEGGA (GET /site/<client>/fiche-pdf de la porte,
  // clé du site), comme son outil fiche_pdf, sans rien envoyer sur WhatsApp. Une annonce masquée ou archivée aussi.
  if (sous === "pdf" && methode === "GET") {
    const s = socle(env);
    if (!s) return json({ erreur: "Le PDF n'est pas disponible ici : Alix n'est pas reliée à cette gestion (réglage de MEGGA)." }, 503);
    const { textes } = await lire(config, github, [CHEMIN_DONNEES]);
    if (!trouverAnnonce(JSON.parse(textes[CHEMIN_DONNEES]), slug).annonce) return json({ erreur: "Annonce introuvable." }, 404);
    const q = new URL(request.url).searchParams;
    // Les coordonnées de la version « marque » sont celles du courtier qui télécharge ; son adresse part dans un
    // en-tête, jamais dans l'URL, qui finit dans les journaux.
    const compte = config.comptes.find((c) => c.courtier === session.courtier)?.email || "";
    const params = new URLSearchParams({ slug, langue: q.get("langue") === "en" ? "en" : "fr", version: q.get("version") === "anonyme" ? "anonyme" : "marque" });
    let r;
    try {
      r = await fetch(`${s.base}/site/${s.client}/fiche-pdf?${params}`, { headers: { authorization: `Bearer ${s.cle}`, "x-gestion-compte": compte }, redirect: "manual" });
    } catch (e) {
      console.error("PDF d'Alix injoignable", e.message);
      return json({ erreur: "Alix ne répond pas. Réessayez dans un instant." }, 502);
    }
    if (r.status === 404) return json({ erreur: "Annonce introuvable." }, 404);
    if (!r.ok || !String(r.headers.get("Content-Type") || "").includes("application/pdf")) {
      console.error("PDF d'Alix refusé", r.status, (await r.text()).slice(0, 200));
      return json({ erreur: "Le PDF n'a pas pu être composé. Réessayez dans un instant." }, 502);
    }
    const nom = /filename="([a-z0-9-]{1,80}\.pdf)"/.exec(r.headers.get("Content-Disposition") || "")?.[1] || `${slug}.pdf`;
    return new Response(r.body, { status: 200, headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nom}"`, "Cache-Control": "no-store" } });
  }

  if (sous === "visibilite" && methode === "PUT") {
    const corps = await request.json().catch(() => null);
    const archive = typeof corps?.archivee === "boolean";
    if (typeof corps?.masquee !== "boolean" && !archive) return json({ erreur: "Il faut masquee ou archivee : true ou false." }, 400);
    const quoi = archive ? (corps.archivee ? "archivée" : "sortie des archives") : corps.masquee ? "masquée" : "affichée de nouveau";
    const v = await ecrireVisibilite(env, config, github, session, slug, quoi, (donnees, annonce) => {
      if (archive) {
        if (!archiverAnnonce(donnees, annonce, corps.archivee)) {
          return { statut: 400, erreur: corps.archivee ? "L'annonce est déjà archivée." : "L'annonce n'est pas archivée." };
        }
      } else if (!masquerAnnonce(donnees, annonce, corps.masquee)) {
        return { statut: 400, erreur: corps.masquee ? "L'annonce est déjà masquée." : "L'annonce est déjà affichée." };
      }
      return null;
    });
    if (v.r.erreur) return json({ erreur: v.r.erreur }, v.r.statut);
    const { r, annonce, masquee } = v;
    // Un geste d'Alix pendant un tour du panneau : sa ligne (gestion/alix-actions.mjs). Hors de ce tour, rien n'est écrit.
    if (session.tour) {
      const genre = (archive ? corps.archivee : corps.masquee) ? (archive ? "archiver" : "masquer") : "remettre";
      await noterAction(env, config, session, { bien: annonce.slug, genre, avant: v.avant, apres: v.apres });
    }
    return json({ sha: r.sha, masquee, ...(archive ? { archivee: !!annonce.archivee } : {}), annonce: { ...annoncePublique(annonce), ...(masquee ? { masquee: true } : {}) } });
  }

  // Effacer un bien, pour de bon (Greg, 26.11.2026) : il sort des sites, de la gestion et de ce qu'Alix lit.
  if (!sous && methode === "DELETE") {
    let titre, apres, site, effaces;
    const r = await modifierDepot(config, github, {
      fichiers: [...AVEC_R2, ...CHEMINS_PAGES],
      modifier: (textes) => {
        const donnees = apres = JSON.parse(textes[CHEMIN_DONNEES]);
        const { annonce } = trouverAnnonce(donnees, slug);
        if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
        if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
        titre = annonce.titre;
        site = siteDe(annonce);
        const ailleurs = (f) => FICHIERS_DES_SITES.includes(f) || CHEMINS_PAGES.some((c) => textes[c].includes(f));
        const liberes = supprimerAnnonce(donnees, annonce).filter((f) => !ailleurs(f));
        // Seuls les fichiers rangés dans R2 s'y effacent : les photos d'origine vivent dans le dépôt.
        const dansR2 = new Set(textes[CHEMIN_R2].split("\n").map((l) => l.trim()));
        effaces = liberes.filter((f) => dansR2.has(f));
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees), [CHEMIN_R2]: listeR2(textes[CHEMIN_R2], [], liberes) },
          message: `Annonce ${slug} supprimée ${provenance(session)}`,
        };
      },
    });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
    // Le bien est effacé de la donnée : la suite ne doit plus faire échouer la réponse. Sa carte quitte les sites tout de
    // suite (la liste des cartes cachées), avant que ses photos ne quittent R2.
    try {
      await ecrireCaches(env, apres, [slug]);
    } catch (e) {
      console.error("effacer", slug, "cartes cachées", e.message);
    }
    await effacerTraces(env, slug, site, effaces, titre, config.modules);
    return json({ sha: r.sha, supprimee: slug, titre });
  }

  // L'ordre, la couverture et le retrait des photos (gestion/photos.mjs).
  if (sous === "photos" && methode === "PUT") return rangerRoute(request, slug, config, session, github);
  // Les légendes des photos, traduites ici, et le retrait d'un PDF (nouvelle gestion, 19.11.2026).
  if (sous === "legendes" && methode === "PUT") return legendesRoute(request, env, slug, config, session, github, traduire);
  if (sous === "documents" && methode === "DELETE") return retirerDocumentRoute(request, env, slug, config, session, github);
  if (sous === "documents" && methode === "PUT") return renommerDocumentRoute(request, env, slug, config, session, github, traduire);
  // Les vidéos : inscrire un fichier déjà dans R2, ou un lien ; en retirer une ; la renommer.
  if (sous === "videos") return videosRoute(request, env, slug, config, session, github, traduire);
  // Une vidéo de plus de 100 Mo, envoyée en parties depuis la gestion (gestion/videos.mjs, Greg, 16.12.2026).
  if (sous === "videos/envoi" || sous === "videos/envoi/fin") return envoiVideoRoute(request, env, slug, sous.endsWith("/fin"), config, session, github);
  // L'anglais de la fiche (Greg, 10.12.2026) : retraduire des passages du français, ou garder l'anglais écrit à la main.
  if ((sous === "traduire" || sous === "garder") && methode === "POST") return anglaisRoute(request, env, slug, sous, config, session, github);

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
    const { annonce: avant } = trouverAnnonce(JSON.parse(etat.textes[CHEMIN_DONNEES]), slug);
    if (!avant) return json({ erreur: "Annonce introuvable." }, 404);
    if (!peutModifier(session, avant)) return json({ erreur: "Cette annonce n'est pas la vôtre." }, 403);
    for (const [i, f] of recus.entries()) {
      f.fichier = photo ? nomPhoto(avant, f.type, i) : nomDocument(avant, f.nom);
      f.cle = photo ? f.fichier : `documents/${f.fichier}`;
    }
    await Promise.all(recus.map((f) => env.PHOTOS.put(f.cle, f.octets, { httpMetadata: { contentType: f.type } })));

    let annonce, masquee;
    const r = await modifierDepot(config, github, {
      fichiers: AVEC_R2,
      modifier: (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        ({ annonce, masquee } = trouverAnnonce(donnees, slug));
        if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
        if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
        const n = (photo ? annonce.photos : annonce.documents || []).length;
        if (n + recus.length > (photo ? MAX_PHOTOS : MAX_DOCUMENTS)) {
          return { statut: 400, erreur: `${photo ? MAX_PHOTOS + " photos" : MAX_DOCUMENTS + " documents"} au plus par annonce.` };
        }
        const seul = recus.length === 1;
        for (const f of recus) {
          if (photo) ajouterPhoto(annonce, f.fichier, (seul && q.get("legende")) || f.legende, seul ? q.get("legende_en") : null);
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
    // Ses premières photos mettent le bien en ligne : Alix en est prévenue, après la réponse.
    if (photo && annonce.photos.length === recus.length && !masquee) attendre(signalerBien(env, annonce));
    return json({
      sha: r.sha,
      fichiers: recus.map((f) => (photo ? `/images/${f.fichier}` : `/documents/${f.fichier}`)),
      photos: annonce.photos.length,
      documents: (annonce.documents || []).length,
      enLigne: annonce.photos.length > 0 && !masquee,
      annonce: { ...annoncePublique(annonce), ...(masquee ? { masquee: true } : {}) },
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

/** Un document public d'une annonce, pour l'aperçu de la gestion (Greg, 22.11.2026) : lu dans R2. Un PDF ou une photo
 *  s'ouvre dans la page ; Word, Excel, PowerPoint ou HEIC se télécharge (Greg, 10.12.2026). Le type suit l'extension,
 *  qui suit toujours le type reconnu à l'envoi. */
export async function documentGestion(env, nom) {
  const type = typeDuFichier(nom);
  if (!env.PHOTOS || !nom || nom.includes("/") || !type || !surLeSite(type)) return json({ erreur: "Introuvable." }, 404);
  const objet = await env.PHOTOS.get("documents/" + nom);
  if (!objet) return json({ erreur: "Introuvable." }, 404);
  return new Response(objet.body, { headers: {
    "Content-Type": type, "Content-Disposition": `${sAffiche(type) ? "inline" : "attachment"}; filename="${nom}"`,
    "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff",
  } });
}

/** Une vidéo déposée (R2 « videos/<nom> »), servie à la gestion par morceaux (Range), comme fichier() du worker :
 *  206 et Content-Range pour une plage. Le type suit l'extension (mp4, mov, m4v, webm), jamais ce que porte l'objet ;
 *  tout autre nom répond 404. */
export async function videoGestion(env, request, nom) {
  const type = typeDeVideo(nom);
  if (!env.PHOTOS || !type) return json({ erreur: "Introuvable." }, 404);
  const morceau = request.headers.has("Range");
  const objet = await env.PHOTOS.get("videos/" + nom, morceau ? { range: request.headers } : undefined);
  if (!objet) return json({ erreur: "Introuvable." }, 404);
  const entetes = new Headers();
  objet.writeHttpMetadata(entetes);
  entetes.set("Content-Type", type);
  entetes.set("Accept-Ranges", "bytes");
  entetes.set("Cache-Control", "private, max-age=3600");
  entetes.set("X-Content-Type-Options", "nosniff");
  const corps = request.method === "HEAD" ? null : objet.body;
  if (morceau && objet.range && objet.range.length !== undefined) {
    const debut = objet.range.offset ?? 0;
    entetes.set("Content-Range", `bytes ${debut}-${debut + objet.range.length - 1}/${objet.size}`);
    entetes.set("Content-Length", String(objet.range.length));
    return new Response(corps, { status: 206, headers: entetes });
  }
  entetes.set("Content-Length", String(objet.size));
  return new Response(corps, { headers: entetes });
}

/** La fiche d'une annonce dans une langue, telle que la gestion et Alix la lisent : {fiche, enregistree, alix, brouillon,
 *  vide, langueTexte}. Les coordonnées sont celles du courtier qui la demande. `site` : la fiche que l'annonce donne, sans ce
 *  qui est rangé. `vide` : la langue jamais enregistrée d'une fiche née par « Nouvelle fiche » dans l'autre langue.
 *  Une fiche supprimée ne range plus de langue (`supprimee` garde l'ancienne, ficheSupprimee) : elle se lit comme
 *  jamais enregistrée. */
function vueFiche(donnees, annonce, langue, chassis, session, site = false) {
  const communes = Object.fromEntries(donnees.facettes.filter((f) => f.champ === "localite_slug").map((f) => [f.nom, (f.en || {}).nom || f.nom]));
  const contact = donnees.courtiers.find((c) => c.slug === session.courtier) || null;
  const rangee = annonce.fiche?.[langue] || null;
  const langueTexte = annonce.fiche?.langueTexte || null;
  return {
    fiche: ficheLue(ficheDe(annonce, { langue, chassis: JSON.parse(chassis), communes, contact }), site ? null : rangee),
    enregistree: !!rangee,
    alix: !!annonce.fiche?.alix,
    brouillon: ficheBrouillon(annonce),
    vide: !!langueTexte && langueTexte !== langue && !rangee,
    langueTexte,
  };
}

/** « Brouillon » (décision de Julien du 17.12.2026) : une fiche née de « Nouvelle fiche » (langueTexte posé) qu'aucune
 *  langue n'a jamais enregistrée, même avant une suppression ; jamais une fiche tirée du site. */
function ficheBrouillon(annonce) {
  const f = annonce.fiche;
  return !!f?.langueTexte && !f.fr && !f.en && !f.supprimee?.fr && !f.supprimee?.en;
}

/** La fiche du bien a été supprimée (DELETE …/fiche) : `supprimee` garde ce qu'elle était, pour la remettre. */
export const ficheSupprimee = (annonce) => !!annonce.fiche && "supprimee" in annonce.fiche;

/** Une ligne de l'écran « Fiches PDF » : le titre et la vignette de la fiche dans la langue de son texte (le français,
 *  sauf une fiche née en anglais). */
export function ligneFiche(a) {
  const langue = a.fiche?.langueTexte === "en" ? "en" : "fr";
  const lue = ficheLue(ficheDe(a, { langue }), a.fiche?.[langue] || null);
  return {
    slug: a.slug, titre: lue.titre, localite: a.localite, reference: a.reference || null,
    vignette: lue.photos[0] || null, brouillon: ficheBrouillon(a), alix: !!a.fiche?.alix,
  };
}

/** DELETE …/fiche {sha} : la fiche quitte le bien (les deux langues) ; `supprimee` la garde telle quelle, avec `alix` et
 *  `langueTexte` à côté (règle 5 : Greg ne les efface pas). POST …/fiche/remettre {sha} : la remet exactement. Le même
 *  verrou que le PUT. Déjà dans l'état demandé : rien n'est écrit. Rend {sha}. */
async function supprimerFicheRoute(request, slug, remettre, config, session, github) {
  const lu = await lireJsonBorne(request);
  if (lu.statut) return json({ erreur: lu.erreur }, lu.statut);
  const corps = lu.corps || {};
  const sha = corps.sha || new URL(request.url).searchParams.get("sha");
  if (!sha) return json({ erreur: "Il manque la version de la donnée (sha)." }, 400);
  let sansChangement = false;
  const r = await modifierDepot(config, github, {
    fichiers: [CHEMIN_DONNEES],
    attendu: sha,
    modifier: (textes) => {
      const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
      const { annonce } = trouverAnnonce(donnees, slug);
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
      const avant = annonce.fiche;
      if (ficheSupprimee(annonce) !== remettre) {
        sansChangement = true;
        return { statut: 200, erreur: "rien" };
      }
      if (remettre) {
        if (avant.supprimee) annonce.fiche = avant.supprimee;
        else delete annonce.fiche;
      } else {
        annonce.fiche = {
          ...(avant?.alix ? { alix: true } : {}), ...(avant?.langueTexte ? { langueTexte: avant.langueTexte } : {}), supprimee: avant || null,
        };
      }
      return {
        auteur: auteurDe(donnees, session),
        fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
        message: `Fiche de l'annonce ${slug} ${remettre ? "remise" : "supprimée"} ${provenance(session)}`,
      };
    },
  });
  if (sansChangement) return json({ sha });
  if (r.erreur) return json({ erreur: r.erreur }, r.statut);
  return json({ sha: r.sha });
}

/** Le brouillon d'une fiche, lu et contrôlé comme au PUT : {annonce, base, fiche, vue, chassis} ou {statut, erreur}.
 *  `base` : la fiche que l'annonce donne dans `langue` ; `fiche` : les six champs du brouillon, puces jointes (règle 3).
 *  `droits` : refusé (403) hors des annonces de l'appelant. */
async function brouillonFiche(corps, langue, slug, config, session, github, droits = false) {
  const { textes } = await lire(config, github, [CHEMIN_DONNEES, CHEMIN_CHASSIS]);
  const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
  const { annonce } = trouverAnnonce(donnees, slug);
  if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
  if (droits && !peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
  const vue = (l) => vueFiche(donnees, annonce, l, textes[CHEMIN_CHASSIS], session, true).fiche;
  const base = vue(langue);
  const faute = erreurFiche(corps.fiche, base.photos);
  if (faute) return { statut: 400, erreur: faute };
  const fiche = { ...Object.fromEntries(CHAMPS_FICHE.map((c) => [c, corps.fiche[c]])), description: listesJointes(corps.fiche.description) };
  return { annonce, base, fiche, vue, chassis: JSON.parse(textes[CHEMIN_CHASSIS]) };
}

/** POST …/fiche/apercu {langue, version, fiche} : le brouillon composé par le socle MEGGA, sans rien écrire. Rend
 *  {pages, hauteur_utile, carte}, la carte des pages du compositeur (fiche/src/typst/pdf.mjs du socle) telle que le
 *  socle la donne (null avec pdfme). Les
 *  filets du PUT d'abord ; le socle par la porte, comme GET …/pdf : POST /site/<client>/fiche-pdf?carte=1, la fiche dans
 *  le corps, le compte du courtier dans un en-tête. Une masquée ou une archivée aussi, comme le PDF. */
async function apercuFicheRoute(request, env, slug, config, session, github) {
  const lu0 = await lireJsonBorne(request);
  if (lu0.statut) return json({ erreur: lu0.erreur }, lu0.statut);
  const { corps } = lu0;
  if (!corps) return json({ erreur: "Requête illisible." }, 400);
  const langue = corps.langue;
  if (langue !== "fr" && langue !== "en") return json({ erreur: "La langue de la fiche est fr ou en." }, 400);
  const version = corps.version === "anonyme" ? "anonyme" : "marque";
  const s = socle(env);
  if (!s) return json({ erreur: "Le PDF n'est pas disponible ici : Alix n'est pas reliée à cette gestion (réglage de MEGGA)." }, 503);
  const b = await brouillonFiche(corps, langue, slug, config, session, github);
  if (b.erreur) return json({ erreur: b.erreur }, b.statut);
  const trop = tropPourLaFiche(ficheLue(b.base, b.fiche));
  if (trop) return json({ erreur: trop }, 400);
  const compte = config.comptes.find((c) => c.courtier === session.courtier)?.email || "";
  const ECHEC_PDF = "Le PDF n'a pas pu être composé. Réessayez dans un instant.";
  let r;
  try {
    r = await fetch(`${s.base}/site/${s.client}/fiche-pdf?carte=1`, {
      method: "POST",
      headers: { authorization: `Bearer ${s.cle}`, "x-gestion-compte": compte, "content-type": "application/json" },
      body: JSON.stringify({ slug, version, langue, fiche: b.fiche }),
      redirect: "manual",
    });
  } catch (e) {
    console.error("aperçu de la fiche injoignable", e.message);
    return json({ erreur: ECHEC_PDF }, 502);
  }
  const lu = String(r.headers.get("Content-Type") || "").includes("application/json") ? await r.json().catch(() => null) : null;
  // Seule l'annonce inconnue du socle est « introuvable » ; ses autres 404 (agent inconnu, réglage manquant) sont une
  // composition impossible.
  if (r.status === 404 && lu?.erreur === "annonce inconnue") return json({ erreur: "Annonce introuvable." }, 404);
  // 422 : le socle refuse la fiche (anonymat, compositeur). Sa raison, écrite en minuscule et sans point, est rendue
  // lisible quand c'est une phrase sans balisage ni lien ; sinon le texte de l'échec.
  const raison = r.status === 422 ? phrasePourGreg(lu?.raison) : null;
  if (raison) return json({ erreur: raison }, 400);
  // `carte` vaut null quand le socle compose avec pdfme (les fiches en arabe).
  const bon = r.ok && lu && Number.isInteger(lu.pages) && lu.pages >= 1 && (lu.carte === null || Array.isArray(lu.carte));
  if (!bon) {
    // Jamais `raison` au journal : elle peut citer un téléphone ou un e-mail relevé par le contrôle anonyme.
    console.error("aperçu de la fiche refusé", r.status, typeof lu?.erreur === "string" ? lu.erreur.slice(0, 100) : "réponse illisible");
    return json({ erreur: ECHEC_PDF }, 502);
  }
  return json({ pages: lu.pages, hauteur_utile: typeof lu.hauteur_utile === "number" ? lu.hauteur_utile : null, carte: lu.carte });
}

/** Une raison du socle mise en phrase pour Greg (majuscule initiale, point final), ou null : sans balisage, sans lien,
 *  sans identifiant ni chemin. Le socle les écrit en minuscule et sans point (FicheRefusee.raison,
 *  packs/immobilier/fiche.py et fiche_blocs.py). */
function phrasePourGreg(raison) {
  if (typeof raison !== "string") return null;
  const t = raison.replace(/\s+/g, " ").trim();
  if (!t || t.length > 400 || /[_{}<>\[\]=\/\\`*#|]|https?:|www\./i.test(t) || !/^[a-zà-öø-ÿ«A-ZÀ-ÖØ-Þ0-9]/.test(t)) return null;
  const phrase = t[0].toLocaleUpperCase("fr") + t.slice(1);
  return /[.!?…]$/.test(phrase) ? phrase : phrase + ".";
}

/** POST …/fiche/traduire {de, fiche} : le brouillon dans l'autre langue, sans rien écrire (gestion/traduction.mjs,
 *  traduireFiche). Les droits du PUT : l'écran l'enregistre ensuite. Rend {fiche}. */
async function traduireFicheRoute(request, env, slug, config, session, github) {
  const lu = await lireJsonBorne(request);
  if (lu.statut) return json({ erreur: lu.erreur }, lu.statut);
  const { corps } = lu;
  if (!corps) return json({ erreur: "Requête illisible." }, 400);
  const de = corps.de;
  if (de !== "fr" && de !== "en") return json({ erreur: "La langue de la fiche est fr ou en." }, 400);
  const b = await brouillonFiche(corps, de, slug, config, session, github, true);
  if (b.erreur) return json({ erreur: b.erreur }, b.statut);
  // Les plafonds du compositeur avant le modèle : une fiche qui ne s'enregistrerait pas ne se traduit pas.
  const trop = tropPourLaFiche(ficheLue(b.base, b.fiche));
  if (trop) return json({ erreur: trop }, 400);
  try {
    const fiche = await traduireFiche(env, b.fiche, { de, base: b.base, autre: b.vue(de === "fr" ? "en" : "fr"), chassis: b.chassis });
    return json({ fiche });
  } catch (e) {
    console.error("traduction de la fiche", e.message);
    return json({ erreur: "La traduction n'a pas pu être faite." }, 502);
  }
}

/**
 * Masquer, afficher, archiver ou sortir des archives une annonce, par modifierDepot : relue, 404 si elle n'existe pas,
 * 403 si elle n'est pas à la session, puis `changer(donnees, annonce, avant)` (avant : {masquee, archivee} relu), qui
 * la change et rend null, ou {statut, erreur} pour refuser sans rien écrire. Le cadenas des sites lit la même liste :
 * les cartes cachées sont réécrites tout de suite. PUT …/visibilite et l'annulation d'un geste d'Alix
 * (gestion/alix.mjs) passent par elle. Rend {r, annonce, masquee, avant, apres}.
 */
export async function ecrireVisibilite(env, config, github, session, slug, quoi, changer) {
  let annonce, apres, masquee, avant, etat;
  const r = await modifierDepot(config, github, {
    fichiers: [CHEMIN_DONNEES],
    modifier: (textes) => {
      const donnees = apres = JSON.parse(textes[CHEMIN_DONNEES]);
      ({ annonce } = trouverAnnonce(donnees, slug));
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
      avant = visibiliteDe(donnees, annonce);
      const refus = changer(donnees, annonce, avant);
      if (refus) return refus;
      masquee = trouverAnnonce(donnees, slug).masquee;
      etat = visibiliteDe(donnees, annonce);
      return {
        auteur: auteurDe(donnees, session),
        fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
        message: `Annonce ${slug} ${quoi} ${provenance(session)}`,
      };
    },
  });
  if (r.erreur) return { r };
  await ecrireCaches(env, apres);
  return { r, annonce, masquee, avant, apres: etat };
}

/** Une ligne par annonce : de quoi la reconnaître sans tout charger, et la
 *  chercher par critères (Alix, chercher_biens) : les chiffres en nombres. */
function resume(a) {
  return {
    slug: a.slug, titre: a.titre, localite: a.localite, adresse: a.adresse, categorie: a.categorie,
    transaction: a.transaction, prix: a.prix, reference: a.reference || null, anciennesReferences: a.anciennesReferences || [], courtier: a.courtier,
    photos: (a.photos || []).length, documents: (a.documents || []).length,
    // La vignette du portefeuille, sinon la première photo : la carte d'un carrousel d'Alix.
    couverture: a.carte || a.photos?.[0]?.[0] || null,
    enLigne: (a.photos || []).length > 0, offMarket: !!a.prive,
    ...chiffresPrix(a.prix),
    chambres: detailNombre(a, "Chambres"), pieces: detailNombre(a, "Pièces"),
    surface: detailNombre(a, "Surface habitable"), terrain: detailNombre(a, "Surface du terrain"),
    // Le quartier (Marbella, Dubaï) : le carnet du marché d'Alix compare par quartier.
    quartier: (a.details || []).find((d) => d[0] === "Quartier")?.[1] || null,
    equipements: a.equipements || [],
  };
}

// chiffresPrix et detailNombre : gestion/vitrine.mjs, qui lit les mêmes nombres.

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
  // Une légende par photo, dans l'ordre des fichiers (facultative).
  const legendes = form.getAll("legende").map((l) => (typeof l === "string" ? l : ""));
  return Promise.all(parts.map(async (f, i) => ({ octets: new Uint8Array(await f.arrayBuffer()), nom: f.name, legende: legendes[i] || null })));
}

// ─── Les mots de passe ───────────────────────────────────────────

async function accesRoute(request, env, route, config, session, github) {
  const admin = session.role === "admin";
  const methode = request.method;

  // Le mot de passe d'un bien, à lire seulement : l'application et Alix.
  const duBien = /^\/annonces\/([a-z0-9-]+)\/acces$/.exec(route);
  if (duBien && methode === "GET") {
    const { textes } = await lire(config, github);
    const annonce = JSON.parse(textes[CHEMIN_DONNEES]).annonces.find((a) => a.slug === duBien[1]);
    if (!annonce) return json({ erreur: "Annonce introuvable." }, 404);
    if (!peutModifier(session, annonce)) return json({ erreur: "Cette annonce n'est pas la vôtre." }, 403);
    if (!annonce.prive) return json({ prive: false, motDePasse: null, verrou: await verrouDuBien(env, annonce, tousLesBiens(JSON.parse(textes[CHEMIN_DONNEES]))) });
    const variable = annonce.cle_acces ? env["MYPROPERTIES_OFFMARKET_" + annonce.cle_acces] : "";
    return json({ prive: true, motDePasse: (await lireAcces(env)).biens[annonce.slug] || variable || null, verrou: null });
  }

  // Alix change un mot de passe (Julien, 12.11.2026 : verrouiller un bien,
  // en changer le mot de passe, changer celui du site) avec les droits du
  // compte au nom duquel elle agit, et envoie le nouveau à la personne. Elle
  // ne relit pas la liste, ni donc celui du site.
  if (session.via === "alix" && methode === "GET") return json({ erreur: "Alix ne relit pas les mots de passe." }, 403);

  if (route === "/acces" && methode === "GET") {
    let acces = await lireAcces(env);
    const { textes } = await lire(config, github);
    const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
    const annonces = donnees.annonces;
    const tous = tousLesBiens(donnees);
    // Un site verrouillé : chaque bien arrivé depuis reçoit son mot de passe ici, à l'ouverture de la gestion.
    const verrous = {};
    for (const s of VERROUS) {
      const v = await lireVerrou(env, s);
      verrous[s] = v.actif;
      // Un bien sans mot de passe, ou dont le mot de passe a déjà servi (brûlé) : il en reçoit un neuf.
      if (v.actif && (Object.keys(v.brules).length || tous.some((a) => siteDe(a) === s && !a.prive && !acces.cles[a.slug]))) acces = await completerVerrou(env, s, tous, true);
    }
    // Les biens réservés à des personnes (Greg, 09.12.2026), le verrou de leur site actif ou non : un mot de passe neuf
    // pour ceux qui n'en ont pas ou dont le mot de passe a servi, comme pour un site verrouillé.
    const reserves = biensReserves((await lirePersonnes(env)).personnes, tous);
    acces = await completerReserves(env, tous, reserves, acces);
    const miennes = new Set(annonces.filter((a) => peutModifier(session, a)).map((a) => a.slug));
    const biens = Object.fromEntries(Object.entries(acces.biens).filter(([slug]) => miennes.has(slug)));
    const cles = Object.fromEntries(Object.entries(acces.cles).filter(([slug]) => miennes.has(slug)));
    // La porte de fspmarbella.com : ouverte ou sous mot de passe (administrateur seulement).
    const portes = admin ? Object.fromEntries(PORTES.map((p) => [p, { actif: !!acces.portes[p]?.actif, motDePasse: acces.portes[p]?.motDePasse || "" }])) : null;
    // Genève : fermé sous le mot de passe du site, ou ouvert à tous (Greg, 16.11.2026).
    if (portes) portes[SITE_PRINCIPAL] = { actif: !(await lireOuverture(env)), motDePasse: acces.site };
    // Le mot de passe commun de chaque site, coupé ou non dans Accès (gestion/personnes.mjs) : Réglages ne montre pas
    // un mot de passe qui n'ouvre plus rien.
    if (portes) for (const [s, actif] of Object.entries(await etatCommun(env))) if (portes[s]) portes[s].commun = actif;
    return json({ site: admin ? acces.site : null, biens, portes, cadenas: admin ? acces.cadenas : null, verrous, cles,
      reserves: [...reserves].filter((slug) => miennes.has(slug)) });
  }

  const corps = await lireJson(request);
  if (methode !== "PUT" || !corps) return json({ erreur: "Requête illisible." }, 400);

  if (route === "/acces/site") {
    if (!admin) return json({ erreur: "Seul un administrateur change le mot de passe du site." }, 403);
    const faute = erreurMotDePasse(corps.motDePasse);
    if (faute) return json({ erreur: faute }, 400);
    // Un mot de passe neuf pour le site : il ouvre, même si le mot de passe commun était coupé dans Accès.
    const acces = await lireAcces(env);
    await ecrireAcces(env, { ...acces, site: corps.motDePasse });
    await rouvrirCommun(env, SITE_PRINCIPAL);
    return json({ ok: true });
  }

  // Le mot de passe du cadenas des annonces (Greg, 15.11.2026) : depuis la gestion seulement.
  if (route === "/acces/cadenas") {
    if (!admin || session.via === "alix") return json({ erreur: "Seul un administrateur change le mot de passe du cadenas, dans la gestion." }, 403);
    const faute = erreurMotDePasse(corps.motDePasse);
    if (faute) return json({ erreur: faute }, 400);
    const acces = await lireAcces(env);
    await ecrireAcces(env, { ...acces, cadenas: corps.motDePasse });
    return json({ ok: true });
  }

  // La porte d'un site public (Greg, 14.11.2026) : le fermer sous mot de passe,
  // le rouvrir. Fermer sans mot de passe neuf reprend le dernier enregistré ;
  // motDePasseSiAbsent (celui qu'Alix a créé) ne sert que s'il n'y en a aucun.
  // La réponse porte le mot de passe en vigueur, pour qu'Alix l'envoie à Greg.
  const porte = /^\/acces\/porte\/([a-z]+)$/.exec(route);
  if (porte) {
    const site = porte[1];
    if (!PORTES.includes(site) && site !== SITE_PRINCIPAL) return json({ erreur: "Site inconnu." }, 404);
    if (!admin) return json({ erreur: "Seul un administrateur ferme ou ouvre le site." }, 403);
    if (typeof corps.actif !== "boolean") return json({ erreur: "Requête illisible." }, 400);
    for (const cle of ["motDePasse", "motDePasseSiAbsent"]) {
      if (corps[cle] == null || corps[cle] === "") continue;
      const faute = erreurMotDePasse(corps[cle]);
      if (faute) return json({ erreur: faute }, 400);
    }
    const acces = await lireAcces(env);
    // Fermer un site, ou lui donner un mot de passe neuf : son mot de passe commun ouvre de nouveau, même s'il était
    // coupé dans Accès (gestion/personnes.mjs). Sinon le mot de passe qu'Alix ou Réglages vient de donner n'ouvrirait rien.
    // Rétabli après les écritures du geste (rouvrirCommun).
    // Genève (Greg, 16.11.2026) : fermé, il demande le mot de passe du site, qu'un mot de passe neuf remplace ;
    // ouvert, il n'en demande aucun. La réponse ne rend que le mot de passe reçu : celui du site ne se relit pas.
    if (site === SITE_PRINCIPAL) {
      if (corps.actif && corps.motDePasse) await ecrireAcces(env, { ...acces, site: corps.motDePasse });
      await ecrireOuverture(env, !corps.actif);
      if (corps.actif) await rouvrirCommun(env, site);
      return json({ ok: true, actif: corps.actif, motDePasse: corps.actif && corps.motDePasse || null });
    }
    const avant = acces.portes[site] || {};
    const motDePasse = corps.motDePasse || avant.motDePasse || corps.motDePasseSiAbsent || "";
    if (corps.actif && !motDePasse) return json({ erreur: "Choisissez un mot de passe pour le site." }, 400);
    await ecrireAcces(env, { ...acces, portes: { ...acces.portes, [site]: { actif: corps.actif, motDePasse } } });
    await ecrirePorte(env, site, corps.actif, motDePasse);
    if (corps.actif) await rouvrirCommun(env, site);
    return json({ ok: true, actif: corps.actif, motDePasse: motDePasse || null });
  }

  // Le verrou des fiches d'un site (Greg, 22.11.2026) : un clic, depuis la gestion ou par Alix. Les cartes
  // restent dans la grille ; chaque fiche demande le mot de passe de son bien, créé ici s'il n'en a pas.
  const verrou = /^\/acces\/verrou\/([a-z]+)$/.exec(route);
  if (verrou) {
    const site = verrou[1];
    if (!VERROUS.includes(site)) return json({ erreur: "Site inconnu." }, 404);
    if (!admin) return json({ erreur: "Seul un administrateur verrouille les biens d'un site." }, 403);
    if (typeof corps.actif !== "boolean") return json({ erreur: "Requête illisible." }, 400);
    const { textes } = await lire(config, github);
    const annonces = tousLesBiens(JSON.parse(textes[CHEMIN_DONNEES]));
    await completerVerrou(env, site, annonces, corps.actif);
    return json({ ok: true, site, actif: corps.actif, biens: annonces.filter((a) => siteDe(a) === site && !a.prive).length });
  }

  // Le mot de passe propre à un bien, changé (gestion ou Alix, pour le courtier du bien ou un admin).
  const cle = /^\/annonces\/([a-z0-9-]+)\/cle$/.exec(route);
  if (cle) {
    const faute = erreurMotDePasse(corps.motDePasse);
    if (faute) return json({ erreur: faute }, 400);
    const { textes } = await lire(config, github);
    const annonces = tousLesBiens(JSON.parse(textes[CHEMIN_DONNEES]));
    const annonce = annonces.find((a) => a.slug === cle[1]);
    if (!annonce) return json({ erreur: "Annonce introuvable." }, 404);
    if (!peutModifier(session, annonce)) return json({ erreur: "Cette annonce n'est pas la vôtre." }, 403);
    if (annonce.prive) return json({ erreur: "Un mandat hors marché garde son propre mot de passe." }, 403);
    const acces = await lireAcces(env);
    const apres = { ...acces, cles: { ...acces.cles, [annonce.slug]: corps.motDePasse } };
    await ecrireAcces(env, apres);
    const site = siteDe(annonce);
    const etat = await lireVerrou(env, site);
    const du = Object.fromEntries(Object.entries(apres.cles).filter(([s]) => annonces.some((a) => a.slug === s && siteDe(a) === site)));
    await ecrireVerrou(env, site, etat.actif, du);
    return json({ ok: true, motDePasse: corps.motDePasse });
  }

  // Un bien : privé ou public, et son mot de passe.
  const slug = route.split("/")[2];
  const prive = corps.prive === true;
  const motDePasse = typeof corps.motDePasse === "string" && corps.motDePasse !== "" ? corps.motDePasse : null;
  if (motDePasse) {
    const faute = erreurMotDePasse(motDePasse);
    if (faute) return json({ erreur: faute }, 400);
  }
  const { textes } = await lire(config, github);
  // Une annonce masquée aussi : elle passe en privé avant de revenir, sans un instant publique (nouvelle gestion).
  const { annonce: actuelle, masquee } = trouverAnnonce(JSON.parse(textes[CHEMIN_DONNEES]), slug);
  if (!actuelle) return json({ erreur: "Annonce introuvable." }, 404);
  if (!peutModifier(session, actuelle)) return json({ erreur: "Cette annonce n'est pas la vôtre." }, 403);
  // Un mandat hors marché ne devient jamais public par Alix : seulement ici, dans la gestion.
  if (actuelle.prive && !prive && session.via === "alix") {
    return json({ erreur: "Un mandat hors marché ne devient pas public depuis WhatsApp." }, 403);
  }
  const acces = await lireAcces(env);
  const variable = actuelle.cle_acces ? env["MYPROPERTIES_OFFMARKET_" + actuelle.cle_acces] : "";
  if (prive && !motDePasse && !acces.biens[slug] && !variable) {
    return json({ erreur: "Choisissez un mot de passe pour ce bien." }, 400);
  }
  if (motDePasse) await ecrireAcces(env, { ...acces, biens: { ...acces.biens, [slug]: motDePasse } });

  // Le passage en privé ou en public change le site : un commit, et le
  // déploiement refait les pages (carte verrouillée, fiche fermée).
  if (!!actuelle.prive === prive) return json({ annonce: { ...annoncePublique(actuelle), ...(masquee ? { masquee: true } : {}) }, redeploiement: false });
  let apres;
  const r = await modifierDepot(config, github, {
    modifier: (t) => {
      const donnees = JSON.parse(t[CHEMIN_DONNEES]);
      const { annonce } = trouverAnnonce(donnees, slug);
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      if (prive) {
        annonce.prive = true;
        annonce.cle_acces = annonce.cle_acces || cleAccesDe(slug);
      } else {
        delete annonce.prive;
      }
      resumesAnglais(donnees);
      apres = annonce;
      return {
        auteur: auteurDe(donnees, session),
        fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
        message: `Annonce ${slug} passée en ${prive ? "privé" : "public"} ${provenance(session)}`,
      };
    },
  });
  if (r.erreur) return json({ erreur: r.erreur }, r.statut);
  return json({ sha: r.sha, annonce: { ...annoncePublique(apres), ...(masquee ? { masquee: true } : {}) }, redeploiement: true });
}

/** Ce qui reste d'un bien effacé hors du dépôt : ses fichiers dans R2, son propriétaire, ses mots de passe, et les
 *  liens des notes vers lui, détachés sous son titre (gestion/notes-d1.mjs), les gestes d'Alix (gestion/alix-actions.mjs). Après le commit, pour ne rien perdre si
 *  l'enregistrement échoue ; un reste qui ne s'efface pas n'arrête rien, il est noté. */
async function effacerTraces(env, slug, site, fichiers, titre, modules) {
  const etapes = await Promise.allSettled([
    ...(env.PHOTOS ? fichiers.map((f) => env.PHOTOS.delete(f)) : []),
    oublierProprietaire(env, slug),
    oublierMotsDePasse(env, slug, site),
    // Sans le module notes, rien à détacher : sa base ne se crée pas (décision 11b.6).
    ...(modules.has("notes") ? [detacher(env, "bien", slug, titre)] : []),
    // Ses gestes faits par Alix dans le panneau ; module éteint, leur base ne se crée pas.
    ...(modules.has("alix-panneau") ? [oublierActions(env, slug)] : []),
  ]);
  for (const e of etapes) if (e.status === "rejected") console.error("effacer", slug, e.reason?.message || e.reason);
}

/** Les biens affichés et masqués (pas les archivés) : un bien masqué au verrouillage a son mot de passe s'il revient. */
const tousLesBiens = (donnees) => [...donnees.annonces, ...(donnees.masquees || []).filter((a) => !a.archivee)];

/** Les biens réservés (Greg, 09.12.2026) : bloqués pour au moins une personne active qui ouvre leur site, et ouverts
 *  pour elle par le mot de passe du bien. Jamais un mandat hors marché. */
function biensReserves(personnes, annonces) {
  const actives = Object.values(personnes).filter((p) => p.biens && etatDe(p) === "active");
  return new Set(annonces.filter((a) => !a.prive && actives.some((p) => p.sites.includes(siteDe(a)) && ouvreParMotDePasse(regleDuBien(p, a.slug))))
    .map((a) => a.slug));
}

/** Un mot de passe de verrou pour chaque bien réservé qui n'en a pas, ou dont le mot de passe a servi (brûlé), sans
 *  changer l'état du verrou de son site (gestion/acces.mjs, completerBiens : rien d'écrit s'il ne manque rien, et le
 *  verrou sous condition). Un échec n'empêche pas la réponse : la lecture suivante recommence. Rend le magasin. */
async function completerReserves(env, tous, reserves, acces) {
  for (const s of VERROUS) {
    const slugs = tous.filter((a) => siteDe(a) === s && !a.prive && reserves.has(a.slug)).map((a) => a.slug);
    if (!slugs.length) continue;
    try {
      acces = await completerBiens(env, s, slugs);
    } catch (e) {
      console.error("biens réservés", s, e.message);
    }
  }
  return acces;
}

/** Le verrou du site d'un bien : { actif, motDePasse }. Site verrouillé et bien sans mot de passe : il en reçoit un. */
async function verrouDuBien(env, annonce, annonces) {
  const site = siteDe(annonce);
  const verrou = await lireVerrou(env, site);
  const actif = verrou.actif;
  let acces = await lireAcces(env);
  if (actif && (!acces.cles[annonce.slug] || verrou.brules[annonce.slug])) acces = await completerVerrou(env, site, annonces, true);
  return { actif, motDePasse: acces.cles[annonce.slug] || null };
}

/**
 * POST /annonces/<slug>/traduire { passages } : retraduit ces passages du français, qui repassent « auto » et sortent
 * de `revoir`. POST /annonces/<slug>/garder { passages } : les sort de `revoir` sans rien changer. passages vaut
 * « tout » ou une liste de "titre", "accroche" et d'indices de blocs de la description. Rend {sha, annonce}.
 */
async function anglaisRoute(request, env, slug, geste, config, session, github) {
  const corps = await lireJson(request);
  if (!corps) return json({ erreur: "Requête illisible." }, 400);
  let annonce, masquee, sansChangement = false;
  const r = await modifierDepot(config, github, {
    fichiers: [CHEMIN_DONNEES],
    modifier: async (textes) => {
      const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
      ({ annonce, masquee } = trouverAnnonce(donnees, slug));
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
      const passages = passagesDe(annonce, corps.passages);
      if (!passages) return { statut: 400, erreur: "Passages inconnus : « tout », ou titre, accroche et numéros de blocs." };
      if (geste === "garder") {
        if (!garder(annonce, passages)) {
          sansChangement = true;
          return { statut: 200, erreur: "rien" };
        }
      } else {
        try {
          await retraduire(env, annonce, passages);
        } catch (e) {
          console.error("traduction", e.message);
          return { statut: 502, erreur: messageTraduction(e) };
        }
      }
      return {
        auteur: auteurDe(donnees, session),
        fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
        message: `Anglais ${geste === "garder" ? "gardé" : "retraduit"} sur l'annonce ${slug} ${provenance(session)}`,
      };
    },
  });
  const vue = () => ({ ...annoncePublique(annonce), ...(masquee ? { masquee: true } : {}) });
  if (sansChangement) return json({ annonce: vue() });
  if (r.erreur) return json({ erreur: r.erreur }, r.statut);
  return json({ sha: r.sha, annonce: vue() });
}

async function lireJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// Le corps d'une route de la fiche (PUT et DELETE …/fiche, remettre, apercu, traduire) : 40 000 caractères de texte au
// plus pour le compositeur (gestion/fiche.mjs, tropPourLaFiche), ses blocs et ses chemins de photo ; le plafond du socle.
const CORPS_FICHE = 256 * 1024;

/** Le JSON d'un corps de CORPS_FICHE octets au plus : {corps} (null s'il est vide ou illisible), ou {statut: 413,
 *  erreur}. La longueur annoncée d'abord, puis celle lue : la lecture s'arrête au-delà, annoncée ou non. */
async function lireJsonBorne(request) {
  const TROP = { statut: 413, erreur: "La fiche est trop lourde pour être enregistrée." };
  const annoncee = request.headers.get("Content-Length");
  if (annoncee != null && Number(annoncee) > CORPS_FICHE) return TROP;
  if (!request.body) return { corps: null };
  const lecteur = request.body.getReader();
  const morceaux = [];
  let lus = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    lus += value.byteLength;
    if (lus > CORPS_FICHE) {
      await lecteur.cancel().catch(() => {});
      return TROP;
    }
    morceaux.push(value);
  }
  const octets = new Uint8Array(lus);
  let i = 0;
  for (const m of morceaux) octets.set(m, (i += m.byteLength) - m.byteLength);
  try {
    return { corps: JSON.parse(new TextDecoder().decode(octets)) };
  } catch {
    return { corps: null };
  }
}
