// Four Seasons Properties — passerelle mot de passe pour les biens off-market.
//
// Le gabarit livre bien un 401.html, mais son formulaire postait vers son
// hébergement d'origine, absent de Cloudflare Pages. Telle
// quelle, la page ne protège donc rien — l'URL de la fiche resterait servie
// directement, et ses photos avec. Ce worker fournit la protection réelle.
//
// UN MOT DE PASSE PAR BIEN. Chaque mandat confidentiel a sa propre variable
// d'environnement, à définir dans Cloudflare Pages → Settings → Environment
// variables → Production, en cochant « Encrypt » :
//
//   MYPROPERTIES_OFFMARKET_<CLÉ>        (la clé est celle du bloc généré ci-dessous)
//
// Un prospect à qui l'on ouvre un mandat ne peut donc pas parcourir les autres :
// le cookie déposé ne vaut que pour le bien déverrouillé.
//
// Sans la variable du bien demandé, l'accès est refusé plutôt qu'ouvert : sur
// un dossier qui exige « discrétion absolue », l'échec doit fermer la porte.
//
// LE MIROIR ANGLAIS. Le site est servi en deux langues, et la protection ne
// distingue pas les deux : /en/property/… et /property/… sont le même bien, le
// même mot de passe et le même cookie. Sans ce dédoublement, la version
// anglaise d'un mandat confidentiel serait publiée en accès libre, ses
// photographies comprises — les photos, elles, n'ont pas de version anglaise et
// se protègent par leur seul chemin.
//
// LA PORTE DU SITE. Par-dessus, le site entier est en préversion privée : un
// seul mot de passe ouvre les 156 pages et les photographies. Il ne remplace
// pas les mots de passe par bien, il s'ajoute devant eux — et n'en ouvre aucun :
// un mandat confidentiel reste fermé à qui n'a que le mot de passe du site.
//
// À l'inverse, une fiche off-market n'est PAS derrière la porte du site. Le
// prospect à qui l'on a communiqué le mot de passe d'un mandat doit pouvoir le
// consulter sans qu'on lui confie en plus l'accès à la préversion entière.
//
// Restent servis sans mot de passe les seuls habillages du gabarit — feuilles,
// scripts, fontes, images du gabarit (cf. CHEMINS_LIBRES) : la page
// d'accès en a besoin pour s'afficher. Les photographies du site, elles, sont
// derrière la porte.

// LES BIENS PAR ACCÈS (Greg, 09.12.2026). Une personne entrée avec son identifiant (cookie mp_personne, quand c'est
// lui qui l'admet) peut avoir une liste de biens (gestion/personnes.mjs, « biens ») : chacun ouvert, ou bloqué pour
// elle. Le chemin d'une requête de cette personne, avant le verrou des fiches et avant la porte (biensDeLaPersonne) :
//   - la fiche d'un bien bloqué (/property/<slug>, /en/…, ou /property/~<jeton>) et ses documents : 404 si sa carte
//     est masquée ; sinon la page « réservé » (le 401 du site), avec le champ du mot de passe du bien si ce mot de
//     passe l'ouvre pour elle (/__acces le vérifie contre le verrou du site, actif ou non, et le brûle), sans champ
//     sinon ; une visite ouverte par ce mot de passe sert la fiche, qui se referme à la fin ;
//   - ses photos, ses vidéos : 404, sauf la photo de sa carte (cadenas, nette, texte visible) et pendant une visite
//     ouverte ; avant le chemin du verrou qui sert à qui a ouvert un bien les photos de ce bien ;
//   - un bien au texte caché : 404 par son slug, sa page « réservé » seulement par son jeton ; un bien caché pour tous
//     (le cadenas des annonces) : 404, et /__acces refuse son mot de passe sans le brûler ; le plan du site : 404 ;
//   - l'accueil (marquerBiens) : la carte masquée retirée ; la carte avec cadenas marquée (data-bloque), sa photo
//     floutée (acces/flous.json) ou absente, son titre, son quartier et son prix absents du HTML quand le texte est
//     caché, et son slug remplacé par un jeton (~<jeton>) qui ne se résout que pour elle.
// Ces réponses sont privées (private, no-store). Les biens de chaque site, leurs photos, leurs vidéos et leurs
// documents viennent de cadenas/biens.json (scripts/myproperties-site-marbella.py), gardé une fois lu sans erreur,
// jamais servi ; tant qu'il manque, ce qu'on ne sait pas rattacher à un bien lui est refusé. Le mot de passe commun,
// un site ouvert ou public sans porte ne changent rien.

// La gestion des annonces (/gestion/, /api/gestion/) a sa propre connexion,
// par courtier : elle passe avant les deux portes. Cf. gestion/serveur.mjs.
import { gestion, relevantDeLaGestion } from "./gestion/serveur.mjs";
// Les sites du client et leur clé dans D1 (la colonne site), pour la liste des mandats hors marché.
import { SITES } from "./gestion/depot.mjs";
// Le client et le site de ce déploiement (scripts/site-config.mjs, depuis clients/<client>/client.json).
import { CLIENT, SITE } from "./site.mjs";
// Les mots de passe changés depuis la gestion (R2, chiffrés), avant les
// variables de Cloudflare. Cf. gestion/acces.mjs.
import { brulerCle, empreinte, lireAcces, lireOuverture, lirePorte, lireVerrou } from "./gestion/acces.mjs";
// Les demandes d'information des fiches (gestion/demandes.mjs).
import { CHEMIN_DEMANDE, recevoirDemande } from "./gestion/demandes.mjs";
// Le cadenas des annonces (Greg, 15.11.2026) : les biens cachés par Greg, et ses clics.
import { CHEMIN_CADENAS, DOSSIER_CARTES, cadenasSite, ficheDe, lireCaches, sansBiensCaches } from "./gestion/cadenas.mjs";
// Les biens renommés : l'ancienne adresse de leur fiche renvoie à la nouvelle (gestion/renommes.mjs).
import { RENOMMES } from "./gestion/renommes.mjs";
// Les essais de mot de passe sur la fiche d'un bien, comptés (gestion/essais.mjs).
import { libererEssai, reserverEssai } from "./gestion/essais.mjs";
import { hmacHex } from "./gestion/signature.mjs";
// Les visites de chaque site, par jour (Julien, 21.12.2026).
import { noterVue } from "./gestion/compteurs.mjs";
// Les accès nominatifs aux trois sites, un identifiant et un mot de passe par personne (Greg, 06.12.2026).
import { COOKIE_PERSONNE, ECHECS_AVIS, accesNominatifs, connecterPersonne, jetonCarte, libererEssaiPersonne, lireFlous, lirePersonnes, motCommunActif, noterConnexion, noterEchecPersonne, ouvreParMotDePasse, sessionDuJeton, personnesDuSite, sansDeconnexion, DUREE_SANS_FIN, prevenir, prevenirConnexion, regleDuBien, reserverEssaiPersonne, veillerEcheances } from "./gestion/personnes.mjs";
// Les photos de biens montrées hors des cartes (l'affiche de l'accueil de Marbella, le fond de la porte de Dubaï).
import { FICHIERS_DES_SITES } from "./gestion/actions.mjs";
// Les pages fabriquées depuis D1 (rendu/servir.mjs), derrière les mêmes portes, avec RENDU=d1. Des fonctions pures :
// sans RENDU, rien n'est lu dans D1.
import { DELAI_D1, lancerVersion, routeDe, servirPage } from "./rendu/servir.mjs";
import { manifesteDe, resumesDuSite } from "./rendu/source.mjs";
import { composerSiteRendu } from "./rendu/site-rendu.mjs";
import DEPLOIEMENT from "./rendu/empreintes.mjs";
import HABILLAGE_ACCUEIL_EN from "./rendu/habillage/accueil.en.mjs";
import HABILLAGE_ACCUEIL_FR from "./rendu/habillage/accueil.fr.mjs";
import HABILLAGE_FICHE_EN from "./rendu/habillage/fiche.en.mjs";
import HABILLAGE_FICHE_FR from "./rendu/habillage/fiche.fr.mjs";

// ─── BLOC GÉNÉRÉ par scripts/myproperties-annonces.py (retiré le 18.12.2026) ───
// Il se refaisait à partir des annonces marquées "prive" du fichier des annonces,
// jusqu'à la bascule ; avec RENDU=d1, les mandats privés se lisent dans D1
// (privesDuSite).
const BIENS_PROTEGES = [];
// ─── FIN DU BLOC GÉNÉRÉ ───

const CHEMIN_AUTH = "/__acces";
const PREFIXE_VARIABLE = "MYPROPERTIES_OFFMARKET_";
const DUREE_COOKIE = 60 * 60 * 24 * 7; // 7 jours

// ─── La porte du site ────────────────────────────────────────────
//
// Le mot de passe de la préversion se change depuis la gestion (bouton
// « Mot de passe du site »), sans toucher au dépôt ni redéployer. À défaut,
// celui de Cloudflare Pages → Settings → Environment variables → Production :
//
//   MYPROPERTIES_ACCES
//
// Sans la variable, c'est la valeur ci-dessous qui ouvre — le contraire du
// choix fait pour les mandats confidentiels, où l'absence ferme. Une porte de
// préversion qui se verrouillerait sur un déploiement incomplet enfermerait
// dehors le client comme n'importe qui, sans rien de confidentiel derrière
// pour le justifier.
const VARIABLE_ACCES = "MYPROPERTIES_ACCES";
const MOT_DE_PASSE_ACCES = "MEGGA";
const COOKIE_ACCES = "mp_acces";
// Fermée après 5 minutes sans activité (Greg, 16.11.2026), comme la gestion : chaque page servie, et
// /__session tant que la page sert (js/myproperties-session.js), repoussent l'échéance ; /__sortie ferme tout
// de suite. Elle était de 30 jours.
const DUREE_ACCES = 5 * 60;
// Sauf l'accès de Greg (gestion/personnes.mjs, sansDeconnexion ; Julien, 14.12.2026) : un an, repoussé à chaque page
// (21.12.2026), sans échéance d'inactivité ; « Déconnexion » le ferme.
const dureeAcces = (session) => session?.duree || DUREE_ACCES;
const CHEMIN_SESSION = "/__session";
const CHEMIN_SORTIE = "/__sortie";

// L'habillage du gabarit, servi sans mot de passe : feuilles, scripts, fontes,
// et les images du gabarit (logos, pictogrammes). En ligne, elles sont rangées
// sous images/charte/ (scripts/myproperties-mise-en-ligne.py, au déploiement) ;
// dans le dépôt, elles portent encore leur identifiant d'export de vingt-quatre
// caractères. Les photographies du site n'ont ni l'un ni l'autre
// (« cologny-01-vue-lac.jpg », « equipe-lea-frossard.png ») et restent derrière
// la porte, où est l'essentiel de ce qu'il y a à garder.
const CHEMINS_LIBRES = [/^\/css\//, /^\/js\//, /^\/fonts\//, /^\/images\/charte\//, /^\/images\/[0-9a-f]{24}_/];

// Le gabarit n'a qu'une phrase d'accroche, écrite pour un mandat confidentiel.
// Devant la porte du site, elle parlerait d'un bien que le visiteur n'a pas
// demandé.
const INTRO_SITE_FR =
  "Ce site est une préversion privée. Saisissez le mot de passe qui vous a été " +
  '<span class="text-no-wrap">communiqué.</span>';
const INTRO_SITE_EN =
  "This site is a private preview. Enter the password you were " +
  '<span class="text-no-wrap">given.</span>';

// La fiche d'un bien sous le verrou de son site (Greg, 22.11.2026).
const INTRO_BIEN_FR =
  "Ce bien est réservé. Saisissez le mot de passe qui vous a été " +
  '<span class="text-no-wrap">communiqué.</span>';
const INTRO_BIEN_EN =
  "This property is reserved. Enter the password you were " +
  '<span class="text-no-wrap">given.</span>';

// ─── Le site Marbella ─────────────────────────────────────────────
//
// Le même worker sert un second site, public, qui ne montre que les biens de
// Marbella (fspmarbella.com, décision de Julien du 13.11.2026). Les deux
// réglages viennent de site.mjs : le site principal garde sa porte et sa gestion,
// le site.mjs écrit pour la copie de Marbella (scripts/site-config.mjs) les ouvre.
const SITE_PUBLIC = SITE.public === true;
const GESTION_ACTIVE = SITE.gestion === true;

// La porte d'un site public (Greg, 14.11.2026) : fspmarbella.com, et depuis
// le 15.11.2026 fspdubai.com, peuvent être fermés sous mot de passe, et
// rouverts, depuis la gestion ou par Alix (gestion/acces.mjs, lirePorte).
// Vide pour le site principal : il a sa propre porte, qu'il peut ouvrir à tous
// depuis le 16.11.2026 (siteOuvert, plus bas). Pour un site à porte (SITE.porte),
// la clé du site, et dans LIBRES_PORTE le fond de la page du mot de passe
// (vidéo et affiche, ou photo), servi avant lui.
const PORTE_SITE = SITE.porte === true ? SITE.cle : "";
const LIBRES_PORTE = libresDeLaPorte(SITE);
const COOKIE_PORTE = "mp_porte";

// Le verrou des fiches (Greg, 22.11.2026, gestion/acces.mjs) : un clic par site ferme la fiche de chaque bien
// sous son propre mot de passe ; les cartes restent dans la grille. Le site de ce worker : celui de sa porte,
// sinon Genève (le site de ce worker, SITE.cle). Un cookie par bien (mp_bien_<slug>), qui n'ouvre que lui, sept jours.
const SITE_VERROU = PORTE_SITE || SITE.cle;
const PREFIXE_COOKIE_BIEN = "mp_bien_";
// Refermer un bien ouvert d'un clic sur son cadenas (Greg, 22.11.2026) : le cookie de ce bien s'efface.
const CHEMIN_FERMER_BIEN = "/__fermer-bien";

// fspgeneva.com, l'adresse du site de Genève depuis le 16.11.2026 (Greg) ; fourseasonsproperties.ch et les autres
// adresses de l'agence y renvoient, à la même adresse (302 le temps de la bascule, puis 301). L'API de la gestion reste servie sous l'ancien
// domaine pour Alix (même clé), et la gestion garde son adresse, gestion.fourseasonsproperties.ch.
// Tout vient de site.mjs : SITE.domaine, SITE.ancien_domaine (l'adresse d'avant, où Alix appelle encore), et
// SITE.anciens_domaines, chacun avec son renvoi (301, ou 302 tant que la bascule se vérifie ; le www du domaine y est,
// en 301).
const DOMAINE = "https://" + SITE.domaine;
const DOMAINE_PRECEDENT = SITE.ancien_domaine || "";
const ANCIENS_DOMAINES = new Map((SITE.anciens_domaines || []).map((a) => [a.domaine, a.renvoi]));
// L'adresse Cloudflare du projet du site principal, et celle de chacun de ses
// déploiements (<id>.myproperties-preview.pages.dev) : retirées à la demande de
// Julien (13.11.2026), elles renvoient au domaine (SITE.pages_dev). Les sites Marbella et Dubaï
// (fsp-marbella, fsp-dubai) gardent la leur : ils n'en ont pas.
const PAGES_DEV = SITE.pages_dev || "";
// La gestion a son adresse (Julien, 13.11.2026) : gestion.fourseasonsproperties.ch (CLIENT.gestion.hote).
// Sur le site lui-même, /gestion/ n'ouvre plus rien à un navigateur ; seule
// Alix, qui présente sa clé (Authorization: Bearer), y passe encore.
const HOTE_GESTION = CLIENT.gestion.hote;
const HOTES_SITE = new Set([SITE.domaine, "www." + SITE.domaine, ...(DOMAINE_PRECEDENT ? [DOMAINE_PRECEDENT, "www." + DOMAINE_PRECEDENT] : [])]);
const introuvable = () => new Response("Introuvable.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

// Le micro : la gestion partage l'origine du site, et seules ses pages l'ouvrent
// (gestion/serveur.mjs, microphone=(self)). Les pages du site, qui chargent des scripts d'ailleurs, le ferment.
export default {
  async fetch(request, env, ctx) {
    const mesures = {};
    chronos.set(request, mesures);
    const reponse = await site.fetch(request, env, ctx);
    if (pageVue(request, reponse)) {
      const ecrire = noterVue(env, SITE_VERROU);
      if (ecrire) ctx?.waitUntil?.(ecrire);
    }
    return minute(relevantDeLaGestion(new URL(request.url).pathname) ? reponse : sansMicro(reponse), mesures);
  },
};

// ─── Les visites (Julien, 21.12.2026) ─────────────────────────────
//
// Une page HTML servie avec succès (200, GET) compte une vue pour le site de ce worker, dans D1 (gestion/compteurs.mjs,
// noterVue : une ligne par site et par jour), cumulée en mémoire et écrite au plus toutes les 30 secondes, après la
// réponse (ctx.waitUntil). Ni cookie, ni identifiant de visiteur, ni adresse. Ne comptent pas : HEAD et les autres
// méthodes, tout ce qui n'est pas une page HTML (photos, vidéos, feuilles, scripts, JSON de /__session), les
// redirections, les 401 de la page du mot de passe et les 404 (même demandés en direct, /401.html, /404.html), la
// gestion (son adresse et /gestion/, /api/gestion/), les chemins techniques (/__…), les préchargements (Purpose ou
// Sec-Purpose : prefetch), les robots vérifiés par Cloudflare et ceux qui se nomment. Les navigateurs intégrés des
// applications (Telegram, Pinterest, Discord) et les téléphones CUBOT comptent : seuls leurs robots d'aperçu
// (TelegramBot, Pinterestbot, Discordbot) se nomment « bot ».
const ROBOTS = /(?<!cu)bot\b|crawl|spider|slurp|scrap|preview|facebookexternalhit|meta-externalagent|whatsapp|skype|embedly|quora|vkshare|w3c_validator|lighthouse|pagespeed|headless|phantom|puppeteer|playwright|selenium|curl\/|wget|python|httpx|axios|node-fetch|undici|go-http|java\/|okhttp|libwww|feed|monitor|uptime|pingdom|check/i;
// Les pages d'erreur, servies en direct (l'une ou l'autre langue, avec ou sans .html).
const PAGES_ERREUR = /^(?:\/en)?\/(?:401|404)(?:\.html)?$/;

/** Cette réponse compte-t-elle une vue ? */
function pageVue(request, reponse) {
  if (request.method !== "GET" || reponse.status !== 200) return false;
  if (!(reponse.headers.get("Content-Type") || "").includes("text/html")) return false;
  const url = new URL(request.url);
  if (url.hostname === HOTE_GESTION || relevantDeLaGestion(url.pathname) || url.pathname.startsWith("/__") || PAGES_ERREUR.test(url.pathname)) return false;
  const but = `${request.headers.get("Purpose") || ""} ${request.headers.get("Sec-Purpose") || ""}`;
  if (/prefetch|prerender/i.test(but)) return false;
  const cf = request.cf || {};
  if (cf.botManagement?.verifiedBot || cf.verifiedBotCategory) return false;
  const agent = request.headers.get("User-Agent") || "";
  return !!agent && !ROBOTS.test(agent);
}

// ─── Le minutage des pages du rendu (Server-Timing) ──────────────
//
// Une réponse du rendu (pageRendue : l'accueil, une fiche, le plan du site, leur copie de repli ou leur 503) porte un
// en-tête Server-Timing (jamais un 404) : ce que servirPage y a mis (d1, fab, rendu ; rendu/servir.mjs), précédé des
// lectures du worker pour cette requête : prives (la liste des mandats hors marché, privesDuSite), caches et verrou
// (lireCaches et lireVerrou, dans R2), en millisecondes, cumulées. Des noms fixes et des durées : ni chemin, ni
// version, ni base, ni erreur, ni état. Une fiche hors marché refusée hors de sa porte n'en porte pas ; les autres
// réponses ne changent pas.
//
// Dans un Worker, performance.now() n'avance qu'aux entrées-sorties : les durées comptent l'attente de D1, du cache
// et de R2, pas le calcul. Une lecture lancée d'avance (lancerLectures) se mesure là où elle est attendue : ce qu'il
// reste à l'attendre. Toutes les lectures R2 ne sont pas mesurées : seules celles de page(), du verrou des fiches lu
// avant page() (site.fetch), de sansBiensCaches, de marquerVerrou et de marquerBiens le sont ; ni lireVerrou dans
// visite() et biensOuverts(), ni lireCaches des biens par accès (biensDeLaPersonne), ni la fiche servie par ce
// parcours, qui passe par une nouvelle Request et ne porte donc pas les durées du worker.

// Par requête : { prives, caches, verrou } (des durées) et rendu (le Server-Timing de servirPage).
const chronos = new WeakMap();

/** La valeur de lire(), et sa durée ajoutée à la mesure `nom` de la requête, quand elle est minutée. */
async function mesurer(request, nom, lire) {
  const mesures = request ? chronos.get(request) : null;
  if (!mesures) return lire();
  const debut = performance.now();
  try {
    return await lire();
  } finally {
    mesures[nom] = (mesures[nom] || 0) + performance.now() - debut;
  }
}

/** La réponse, avec Server-Timing si elle vient du rendu ; sinon telle quelle. */
function minute(reponse, mesures) {
  if (!mesures.rendu) return reponse;
  const parts = ["prives", "caches", "verrou"].filter((nom) => mesures[nom] !== undefined)
    .map((nom) => `${nom};dur=${Math.round(mesures[nom] * 10) / 10}`);
  const entetes = new Headers(reponse.headers);
  entetes.set("Server-Timing", [...parts, mesures.rendu].join(", "));
  return new Response(reponse.body, { status: reponse.status, statusText: reponse.statusText, headers: entetes });
}

// ─── Les lectures lancées ensemble ───────────────────────────────
//
// L'accueil et les fiches (GET ou HEAD) lisent, l'une après l'autre, la liste des biens cachés (lireCaches) et le
// verrou du site (lireVerrou) dans R2, et avec RENDU=d1 la version de D1 (lancerVersion, rendu/servir.mjs) ; une
// fiche lit avant elles la liste des mandats hors marché (privesDuSite). lancerLectures lance les trois premières au
// début de la requête, avant bienProtege : elles courent ensemble, et avec la liste des mandats. Chaque fonction qui
// en a besoin prend ensuite la lecture de sa requête (cachesDe, verrouDe, pageRendue, privesDuSite) : rien ne
// change de ce qu'elle décide ni de son ordre, seule l'attente se chevauche. Les gardes de 10 s (R2) et de 2 s
// (version) restent celles de gestion/ et de rendu/source.mjs. Une lecture n'est partagée qu'avec sa requête, jamais
// avec une autre (une promesse d'une requête ne s'attend pas dans une autre, dans un Worker). Une lecture lancée qui
// échoue n'est jamais un rejet non géré : lireCaches et lireVerrou n'échouent pas (un R2 illisible donne la valeur
// vide, comme avant), et la version est jugée par servirPage et privesDuSite, comme leur propre lecture. Server-Timing
// mesure chaque lecture là où elle est attendue : ce qu'il reste à attendre, pas la lecture entière. Rien n'est lancé
// pour les autres chemins (feuilles, scripts, images, robots.txt, gestion, API), qui n'arrivent pas jusqu'ici ou ne
// sont ni un accueil ni une fiche.

// Par requête : { caches, verrou, version } (des promesses).
const avances = new WeakMap();
const ACCUEIL = /^(?:\/|\/index(?:\.html)?|\/en\/?|\/en\/index(?:\.html)?)$/;

function lancerLectures(request, env, url) {
  if (request.method !== "GET" && request.method !== "HEAD") return;
  if (!ACCUEIL.test(url.pathname) && !ficheDe(url.pathname)) return;
  const sansRejet = (promesse) => {
    promesse.catch(() => {});
    return promesse;
  };
  avances.set(request, {
    caches: sansRejet(lireCaches(env)),
    verrou: sansRejet(lireVerrou(env, SITE_VERROU)),
    version: env.RENDU === "d1" ? lancerVersion(env, url.pathname) : null,
  });
}

/** La liste des biens cachés : celle lancée pour la requête, sinon lireCaches. */
function cachesDe(request, env) {
  return (request && avances.get(request)?.caches) || lireCaches(env);
}

/** Le verrou du site : celui lancé pour la requête, sinon lireVerrou. */
function verrouDe(request, env) {
  return (request && avances.get(request)?.verrou) || lireVerrou(env, SITE_VERROU);
}

function sansMicro(reponse) {
  if (!(reponse.headers.get("Content-Type") || "").includes("text/html")) return reponse;
  const entetes = new Headers(reponse.headers);
  entetes.set("Permissions-Policy", "microphone=()");
  return new Response(reponse.body, { status: reponse.status, statusText: reponse.statusText, headers: entetes });
}

const site = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Une seule forme d'adresse (relecture du 17.11.2026). Cloudflare Pages décode les %xx et fusionne les « // » avant
    // de servir un fichier, alors que les portes ci-dessous comparent l'adresse telle qu'elle arrive : une fiche
    // off-market demandée sous /property/…-marke%74 passait à côté de son mot de passe. Aucune adresse du site n'a
    // besoin de % ni de « // » : on renvoie à la forme propre, qui repasse par les portes, ou 404 si elle n'en a pas.
    const propre = adressePropre(url.pathname);
    if (propre === null) return introuvable();
    if (propre !== url.pathname) {
      return new Response(null, { status: ["GET", "HEAD"].includes(request.method) ? 301 : 308, headers: { Location: propre + url.search } });
    }

    // La fiche d'un bien renommé (le château de Satigny, 22.11.2026) : l'ancienne adresse renvoie à la nouvelle, avant
    // toute porte, pour que les liens déjà envoyés aux clients marchent encore.
    const renomme = /^(\/en)?\/property\/([a-z0-9-]+?)(\.html)?\/?$/.exec(url.pathname);
    if (renomme && RENOMMES[renomme[2]]) {
      return new Response(null, { status: 301, headers: { Location: `${renomme[1] || ""}/property/${RENOMMES[renomme[2]]}${url.search}` } });
    }

    // myproperties.ch ne sert plus de site : il renvoie vers le domaine de
    // Four Seasons Properties, à la même adresse.
    // Sous l'ancien domaine, ce qu'Alix appelle ou envoie reste servi sur place : l'API de la gestion (sa clé) et les
    // liens signés des vidéos et des photos (?jeton=), que Meta va chercher sans suivre une redirection.
    const pourAlix = !!DOMAINE_PRECEDENT && url.hostname.endsWith(DOMAINE_PRECEDENT) && (
      (relevantDeLaGestion(url.pathname) && (request.headers.get("authorization") || "").startsWith("Bearer "))
      || ((url.pathname.startsWith(PREFIXE_VIDEOS) || url.pathname.startsWith(PREFIXE_PHOTOS)) && url.searchParams.has("jeton")));
    const vers = (statut) => new Response(null, { status: statut, headers: { Location: DOMAINE + url.pathname + url.search } });
    if (ANCIENS_DOMAINES.has(url.hostname) && !pourAlix) {
      // 302 le temps de la bascule (un retour arrière reste possible) ; 308 pour un envoi (POST), qui garde sa méthode.
      const statut = ANCIENS_DOMAINES.get(url.hostname);
      return vers(["GET", "HEAD"].includes(request.method) ? statut : 308);
    }
    if (PAGES_DEV && (url.hostname === PAGES_DEV || url.hostname.endsWith("." + PAGES_DEV))) {
      return vers(["GET", "HEAD"].includes(request.method) ? 301 : 308);
    }

    // L'adresse de la gestion : la gestion, ses fichiers, et rien d'autre.
    if (url.hostname === HOTE_GESTION) {
      if (!GESTION_ACTIVE) return introuvable();
      if (url.pathname === "/") return Response.redirect(`${url.origin}/gestion/`, 302);
      if (!relevantDeLaGestion(url.pathname)) {
        if (CHEMINS_LIBRES.some((motif) => motif.test(url.pathname))) return env.ASSETS.fetch(request);
        return Response.redirect(DOMAINE + url.pathname + url.search, 302);
      }
    }

    if (relevantDeLaGestion(url.pathname)) {
      // Le site Marbella n'a pas de gestion : ses annonces se gèrent sur le
      // site principal.
      if (!GESTION_ACTIVE) return introuvable();
      if (HOTES_SITE.has(url.hostname) && !(request.headers.get("authorization") || "").startsWith("Bearer ")) return introuvable();
      // attendre : ce qui part après la réponse (un bien mis en ligne, signalé à Alix).
      return gestion(request, env, { attendre: (promesse) => ctx?.waitUntil(promesse) });
    }

    // Une vidéo ou une photo demandée par WhatsApp, avec le lien temporaire
    // signé par Alix (les photos : les cartes de ses carrousels).
    for (const [prefixe, genre] of [[PREFIXE_VIDEOS, "video"], [PREFIXE_PHOTOS, "photo"]]) {
      if (!url.pathname.startsWith(prefixe) || !url.searchParams.has("jeton")) continue;
      const nom = decodeURIComponent(url.pathname.slice(prefixe.length));
      if (!nom.includes("/") && await jetonValide(env, genre, nom, url.searchParams.get("jeton"))) {
        return prive(await fichier(request, env, url));
      }
      return new Response("Lien expiré.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }

    // Le cadenas : une session ouverte par son mot de passe, sur un visiteur
    // déjà admis sur le site. Les cartes des biens cachés ne se servent qu'ainsi.
    if (url.pathname === CHEMIN_CADENAS) {
      return cadenasSite(request, env, {
        admis: async () => SITE_PUBLIC ? porteOuverte(request, env)
          : await siteOuvert(env) || !!(await sessionSite(request, env)),
        gestionLocale: GESTION_ACTIVE ? (requete) => gestion(requete, env) : null,
      });
    }
    if (url.pathname.startsWith(DOSSIER_CARTES)) return introuvable();
    // Le code du rendu (rendu/*.mjs, habillages compris) est déployé avec le site, jamais servi ; site.mjs non plus.
    if (url.pathname.startsWith(DOSSIER_RENDU) || url.pathname === "/site.mjs") return introuvable();

    // La session du site (Greg, 16.11.2026) : prolongée tant que la page sert, fermée d'un clic.
    if (url.pathname === CHEMIN_SESSION) {
      const s = await sessionSite(request, env);
      // La durée dit à la page quand se fermer (js/myproperties-session.js).
      return prolonger(new Response(JSON.stringify(s ? { connecte: true, duree: dureeAcces(s) } : { connecte: false }), {
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      }), s);
    }
    // Refermer un bien ouvert, d'un clic sur son cadenas : son cookie s'efface (et celui de son ancien slug).
    if (url.pathname === CHEMIN_FERMER_BIEN && request.method === "POST") {
      let slug = String((await request.json().catch(() => ({}))).slug || "");
      // La carte d'un bien au texte caché porte un jeton (biens par accès) : il ne se résout que pour cette personne.
      const jeton = /^~([0-9a-f]{16})$/.exec(slug);
      if (jeton) {
        const qui = await personneAListe(request, env);
        slug = (qui && await slugDuJeton(env, url, qui, jeton[1])) || "";
      }
      if (!/^[a-z0-9-]{1,120}$/.test(slug)) return new Response(null, { status: 400 });
      const entetes = new Headers({ "Cache-Control": "no-store" });
      for (const nom of [slug, ...Object.entries(RENOMMES).filter(([, nouveau]) => nouveau === slug).map(([ancien]) => ancien)]) {
        entetes.append("Set-Cookie", `${PREFIXE_COOKIE_BIEN}${nom}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
      }
      return new Response(null, { status: 204, headers: entetes });
    }
    if (url.pathname === CHEMIN_SORTIE) {
      const entetes = new Headers({ Location: url.pathname.startsWith(PREFIXE_MIROIR) || url.searchParams.get("l") === "en" ? "/en/" : "/", "Cache-Control": "no-store" });
      // Tout ce que la visite a ouvert : le site, la porte, le cadenas, et chaque fiche off-market (relecture du 16.11.2026).
      const ouverts = (request.headers.get("Cookie") || "").split(";").map((m) => m.trim().split("=")[0]).filter((n) => /^mp_(?:offmarket|bien)_[a-z0-9_-]+$/.test(n));
      for (const nom of [COOKIE_ACCES, COOKIE_PORTE, COOKIE_PERSONNE, "mp_cadenas", ...new Set(ouverts)]) {
        entetes.append("Set-Cookie", `${nom}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=${nom === "mp_cadenas" ? "Strict" : "Lax"}`);
      }
      return new Response(null, { status: 303, headers: entetes });
    }

    if (url.pathname === CHEMIN_AUTH) {
      return request.method === "POST"
        ? traiteConnexion(request, env, url, ctx)
        : new Response(null, { status: 303, headers: { Location: "/" } });
    }

    // Une demande d'information : reçue d'un visiteur admis, sur le site ou
    // sur la fiche privée qu'il a ouverte.
    if (url.pathname === CHEMIN_DEMANDE) {
      return recevoirDemande(request, env, {
        attendre: (promesse) => ctx?.waitUntil(promesse),
        admis: async (chemin) => {
          // Une fiche ouverte par le mot de passe de son bien, sous le verrou du site : la demande passe, porte fermée ou non.
          const ouverte = ficheDe(chemin || "");
          if (ouverte) {
            const verrou = await lireVerrou(env, SITE_VERROU);
            if (verrou.actif && await visite(request, env, ouverte)) return true;
          }
          if (SITE_PUBLIC) return porteOuverte(request, env);
          const visee = await bienProtege(env, chemin);
          // Aucune liste des biens privés : la page d'où part la demande ne se juge pas, refusée.
          if (visee === LISTE_INCONNUE) return false;
          const motDuBien = visee ? await motDePasseDe(env, visee) : "";
          if (motDuBien && await cookieValide(request, env, nomCookie(visee), motDuBien)) return true;
          // Genève ouvert à tous : une demande depuis une page du site, pas depuis une fiche off-market.
          if (!visee && await siteOuvert(env)) return true;
          return !!(await sessionSite(request, env));
        },
      });
    }

    // L'accueil et les fiches : leurs lectures lentes partent ensemble (lancerLectures), et la liste des mandats hors
    // marché, que bienProtege attend, avec elles.
    lancerLectures(request, env, url);
    const bien = await bienProtege(env, url.pathname, request);
    if (bien === LISTE_INCONNUE) return indisponible();
    if (bien) {
      const motDePasse = await motDePasseDe(env, bien);
      // Aucun mot de passe configuré : on refuse. Un déploiement incomplet ne
      // doit jamais publier par accident un bien dont la diffusion est interdite.
      if (!motDePasse) {
        return pageAcces(env, url, url.pathname, "Accès non configuré.", 503);
      }
      if (await cookieValide(request, env, nomCookie(bien), motDePasse)) {
        return prive(await fichier(request, env, url, { porteDuBien: true }));
      }
      return pageAcces(env, url, url.pathname, null, 401);
    }

    // Tout le reste du site : la porte de la préversion.
    if (CHEMINS_LIBRES.some((motif) => motif.test(url.pathname))) {
      return env.ASSETS.fetch(request);
    }
    // Les biens bloqués pour la personne entrée (Greg, 09.12.2026) : avant le verrou des fiches, qui passe avant la
    // porte, et avant les photos servies à qui a ouvert un bien sous le verrou.
    const reservee = await biensDeLaPersonne(request, env, url);
    if (reservee) return reservee;
    // Le verrou des fiches : comme un mandat hors marché, la fiche d'un bien verrouillé passe avant la porte du
    // site. Son mot de passe l'ouvre, elle et les photos, sans ouvrir le reste du site.
    if (ficheDe(url.pathname) || url.pathname.startsWith(PREFIXE_DOCUMENTS)) {
      const verrou = await mesurer(request, "verrou", () => verrouDe(request, env));
      if (verrou.actif && (ficheDe(url.pathname) || (await bienDuDocument(env, url, url.pathname, slugsDuVerrou(verrou))).length)) {
        return page(request, env, url);
      }
    }
    // Qui a ouvert un bien sous le verrou n'a que sa fiche : ses photos et ses vidéos, et les fichiers communs du site.
    // Les autres suivent le chemin habituel (la porte).
    if ((url.pathname.startsWith(PREFIXE_PHOTOS) || url.pathname.startsWith(PREFIXE_VIDEOS)) && await fichierDUnBienOuvert(request, env, url)) {
      return prive(await fichier(request, env, url));
    }
    // Un site public (le site Marbella) n'a pas de porte, sauf si Greg l'a fermé.
    if (SITE_PUBLIC) {
      if (LIBRES_PORTE.includes(url.pathname)) return page(request, env, url);
      if (await porteOuverte(request, env)) {
        ctx?.waitUntil?.(veillerEcheances(env, SITE_VERROU));
        return prolonger(await page(request, env, url), await sessionSite(request, env));
      }
      return pageAcces(env, url, url.pathname, null, 401);
    }
    // Le fond de la page du mot de passe (la vidéo de Genève), servi avant lui.
    if (LIBRES_PORTE.includes(url.pathname)) return fichier(request, env, url);
    // Genève ouvert à tous par Greg : les pages sans mot de passe, toujours sans les biens masqués.
    if (await siteOuvert(env)) return page(request, env, url);
    const session = await sessionSite(request, env);
    if (session) {
      // La veille de l'échéance d'un accès éphémère, Greg est prévenu (gestion/personnes.mjs) : vérifié en passant.
      ctx?.waitUntil?.(veillerEcheances(env, SITE_VERROU));
      return prolonger(photoEnCache(prive(await page(request, env, url)), url), session);
    }
    return pageAcces(env, url, url.pathname, null, 401);
  },
};

/** L'adresse sans %xx ni « // », comme Pages la sert ; null si elle n'a pas de forme propre (caractère hors du site,
 *  encodage cassé, « . » ou « .. »). Toujours un chemin qui commence par un seul « / ». */
function adressePropre(chemin) {
  if (!chemin.includes("%") && !chemin.includes("//")) return chemin;
  let nu;
  try {
    nu = chemin.split("/").map((morceau) => decodeURIComponent(morceau)).join("/");
  } catch {
    return null;
  }
  nu = nu.replace(/\/{2,}/g, "/");
  if (!/^\/[A-Za-z0-9._@~\/-]*$/.test(nu) || nu.split("/").some((morceau) => morceau === "." || morceau === "..")) return null;
  return nu;
}

/** La session du visiteur sur ce site, s'il en a une : {nom, valeur} du cookie qui l'admet. Un site public ouvert
 *  n'en a pas (rien à fermer). Le cookie du mot de passe commun, tant que Greg ne l'a pas coupé ; sinon celui d'une
 *  personne (gestion/personnes.mjs), qui vaut tant que son accès ouvre ce site. */
async function sessionSite(request, env) {
  if (SITE_PUBLIC) {
    if (!PORTE_SITE) return null;
    const porte = await lirePorte(env, PORTE_SITE);
    if (!porte.actif) return null;
    const scelle = await sceau(env, COOKIE_PORTE, porte.empreinte);
    if (await motCommunActif(env, SITE_VERROU) && await cookieEgal(request, COOKIE_PORTE, scelle)) return { nom: COOKIE_PORTE, valeur: scelle };
    return sessionPersonne(request, env);
  }
  if (await siteOuvert(env)) return null;
  if (await motCommunActif(env, SITE_VERROU)) {
    const valeur = await sceau(env, COOKIE_ACCES, await sha256(await motDePasseSite(env)));
    if (await cookieEgal(request, COOKIE_ACCES, valeur)) return { nom: COOKIE_ACCES, valeur };
  }
  return sessionPersonne(request, env);
}

/** La session d'une personne sur ce site : son cookie, s'il ouvre encore. */
async function sessionPersonne(request, env) {
  const valeur = valeurCookie(request, COOKIE_PERSONNE);
  const s = valeur && await sessionDuJeton(env, SITE_VERROU, valeur);
  if (!s) return null;
  if (!sansDeconnexion(s.id)) return { nom: COOKIE_PERSONNE, valeur };
  // L'accès de Greg : un cookie neuf, sa fin repoussée d'un an, à chaque page (gestion/personnes.mjs, sessionDuJeton).
  return { nom: COOKIE_PERSONNE, valeur: s.jeton || valeur, duree: DUREE_SANS_FIN };
}

/** La réponse, avec le cookie de la session repoussé de DUREE_ACCES (un an pour Greg, avec un jeton neuf). Une réponse
 *  qui porte ce cookie ne se garde dans aucun cache partagé : « private, no-store », sauf si elle était déjà privée
 *  (les photos de Genève, une heure dans le navigateur : photoEnCache) ou hors de tout cache (no-store). */
function prolonger(reponse, session) {
  if (!session) return reponse;
  const entetes = new Headers(reponse.headers);
  entetes.append("Set-Cookie", `${session.nom}=${session.valeur}; Path=/; Max-Age=${dureeAcces(session)}; HttpOnly; Secure; SameSite=Lax`);
  if (!/\b(?:private|no-store)\b/i.test(entetes.get("Cache-Control") || "")) entetes.set("Cache-Control", "private, no-store");
  return new Response(reponse.body, { status: reponse.status, statusText: reponse.statusText, headers: entetes });
}

// ─── Décisions ───────────────────────────────────────────────────

const PREFIXE_MIROIR = "/en";

function normalise(chemin) {
  return chemin.replace(/\.html$/, "").replace(/\/$/, "");
}

/** Le chemin français d'une page, que la demande vise l'une ou l'autre langue. */
function sansLangue(chemin) {
  if (chemin === PREFIXE_MIROIR) return "/";
  return chemin.startsWith(PREFIXE_MIROIR + "/")
    ? chemin.slice(PREFIXE_MIROIR.length)
    : chemin;
}

/** Le bien auquel appartient ce chemin — sa fiche, dans l'une ou l'autre
 *  langue, ou l'une de ses photos, qui n'en ont qu'une. */
function bienDe(chemin) {
  const nu = normalise(sansLangue(chemin));
  return BIENS_PROTEGES.find(
    (bien) => bien.chemin === nu || bien.photos.includes(chemin)) || null;
}

// ─── Les mandats hors marché lus dans D1 ─────────────────────────
//
// Avec RENDU=d1, les biens protégés sont l'union de BIENS_PROTEGES (le bloc écrit au déploiement) et de la dernière
// liste des mandats hors marché lue dans D1 : les annonces « prive » des trois sites, masquées comprises. Un bien
// passé en privé demande son mot de passe à la requête suivante (la version de D1 se relit toutes les 2 secondes).
// Chaque bien, comme regenere_passerelle() de scripts/myproperties-annonces.py : sa fiche, ses photos, sa carte, ses
// documents, ses vidéos.
//
// Chaque lecture réussie range aussi la liste dans le cache, sous une clé fixe par site, sans version. D1 ne répond
// pas : la dernière liste lue, qui n'expire jamais pendant la panne ; un isolat neuf la reprend dans le cache. Un bien
// hors de l'union est servi depuis sa copie gardée s'il en a une (rendu/servir.mjs n'en garde jamais pour une fiche
// privée). Aucune liste connue (ni en mémoire, ni dans le cache, D1 en échec ou trop lent) : un bien de BIENS_PROTEGES
// garde sa porte ; toute autre fiche, photo, document ou vidéo d'un bien rend 503, sans corps (LISTE_INCONNUE,
// indisponible), ni page, ni copie gardée, ni fichier. Les fichiers libres (CHEMINS_LIBRES, LIBRES_PORTE,
// FICHIERS_DES_SITES), l'accueil et le plan du site ne sont pas concernés. La porte passe avant le rendu, son cache et
// son repli. Sans RENDU=d1, bienProtege vaut bienDe.

// La dernière liste lue : { brut (les résumés lus), liste, rangee (heure de sa dernière copie dans le cache) }.
let privesD1 = { brut: null, liste: null, rangee: 0 };
// La copie du cache est reposée au moins toutes les 10 minutes, même sans changement (un cache peut l'évincer).
const RANGER_PRIVES = 10 * 60 * 1000;
// Après un échec, D1 n'est pas relu pendant 5 secondes (par base) : une page ne l'attend pas deux fois.
const echecsPrives = new WeakMap();
const RELIRE_PRIVES = 5 * 1000;
// La clé du client y est : deux clients dont un site porte la même clé ne partagent pas leur copie.
const clePrives = (site) => `https://rendu/${CLIENT.cle}/${site.cle}/prives`;

/** Le mandat hors marché d'un résumé de D1, sous la forme de BIENS_PROTEGES. Sans clé d'accès, une clé tirée du slug. */
function bienPrive(a) {
  const f = a.fichiers && typeof a.fichiers === "object" ? a.fichiers : {};
  const noms = (liste) => (Array.isArray(liste) ? liste.filter((n) => typeof n === "string" && n) : []);
  return {
    chemin: `/property/${a.slug}`,
    cle: String(a.cle_acces || "") || cleDuSlug(a.slug),
    photos: [...noms(f.photos).map((n) => PREFIXE_PHOTOS + n), ...(typeof a.carte === "string" && a.carte ? [PREFIXE_PHOTOS + a.carte] : []),
      ...noms(f.documents).map((n) => PREFIXE_DOCUMENTS + n), ...noms(f.videos).map((n) => PREFIXE_VIDEOS + n)],
  };
}
const cleDuSlug = (slug) => "BIEN_" + String(slug).toUpperCase().replace(/[^A-Z0-9]/g, "_");

// Une liste relue dans le cache : un tableau de biens bien formés, ou null.
function listeLisible(lu) {
  if (!Array.isArray(lu)) return null;
  const forme = (b) => b && typeof b.chemin === "string" && typeof b.cle === "string" && Array.isArray(b.photos)
    && b.photos.every((p) => typeof p === "string");
  return lu.every(forme) ? lu : null;
}

/** Les mandats hors marché lus dans D1 ; D1 ne répond pas : la dernière liste connue (mémoire, puis cache), ou null. */
async function privesDuSite(env, site, versionLancee = null) {
  const db = env.ANNONCES;
  const cache = globalThis.caches?.default ?? null;
  try {
    if (!db) throw new Error("ANNONCES absent");
    if ((echecsPrives.get(db) || 0) > Date.now()) throw new Error("D1 en échec récent");
    // Les résumés de chaque site, gardés par version dans rendu/source.mjs : relus seulement quand D1 change.
    // La version lancée d'avance pour cette requête (lancerLectures), sinon chaque site la lit (resumesDuSite).
    const lus = await borneD1((async () => {
      const v = versionLancee ? await versionLancee : undefined;
      return Promise.all(SITES.map((s) => resumesDuSite(db, s, v)));
    })());
    const brut = lus.flatMap((r) => [r.annonces, r.masquees]);
    const change = !privesD1.brut || brut.some((a, i) => a !== privesD1.brut[i]);
    if (change) {
      // Un bien venu de masquees porte « masquee » : bienProtege ne le garde que pour ses fichiers.
      const prives = (biens, masquee) => biens.filter((a) => a && a.prive && /^[a-z0-9-]{1,120}$/.test(String(a.slug)))
        .map((a) => (masquee ? { ...bienPrive(a), masquee: true } : bienPrive(a)));
      const liste = lus.flatMap((r) => [...prives(r.annonces, false), ...prives(r.masquees, true)]);
      privesD1 = { brut, liste, rangee: 0 };
    }
    if (change || Date.now() - privesD1.rangee > RANGER_PRIVES) {
      privesD1.rangee = Date.now();
      try {
        await cache?.put(clePrives(site), new Response(JSON.stringify(privesD1.liste), {
          headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=31536000" },
        }));
      } catch (e) {
        console.error("biens privés : cache refusé", e?.message);
      }
    }
    return privesD1.liste;
  } catch (e) {
    if (db && !/échec récent/.test(e.message)) {
      echecsPrives.set(db, Date.now() + RELIRE_PRIVES);
      console.error("biens privés D1", e.message);
    }
    if (privesD1.liste) return privesD1.liste;
    try {
      const r = await cache?.match(clePrives(site));
      const liste = r ? listeLisible(JSON.parse(await r.text())) : null;
      if (liste) privesD1 = { brut: null, liste, rangee: 0 };
      return liste;
    } catch (err) {
      console.error("biens privés : cache illisible", err?.message);
      return null;
    }
  }
}

// Ce que rend bienProtege quand la liste des biens privés n'est pas connue : la requête rend 503 (indisponible).
const LISTE_INCONNUE = Object.freeze({ listeInconnue: true });

/** La seule réponse à LISTE_INCONNUE : 503, sans corps, jamais gardée. */
function indisponible() {
  return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
}

/** Un fichier servi à tous, qui n'est le fichier d'aucun bien : la charte, le fond de la page d'accès, les fichiers
 *  communs des sites. */
function fichierLibre(chemin) {
  if (CHEMINS_LIBRES.some((motif) => motif.test(chemin)) || LIBRES_PORTE.includes(chemin)) return true;
  const prefixe = [PREFIXE_PHOTOS, PREFIXE_DOCUMENTS, PREFIXE_VIDEOS].find((p) => chemin.startsWith(p));
  let nom = "";
  try {
    nom = prefixe ? decodeURIComponent(chemin.slice(prefixe.length)) : "";
  } catch {
    return false;
  }
  return !!nom && FICHIERS_DES_SITES.includes(nom);
}

/**
 * Le mandat hors marché auquel appartient ce chemin : bienDe, et avec RENDU=d1 la dernière liste lue dans D1.
 * Aucune liste connue : LISTE_INCONNUE pour une fiche ou un fichier de bien hors de BIENS_PROTEGES.
 * request : la requête dont la lecture de la liste est minutée (Server-Timing), s'il y en a une.
 * La fiche d'un bien de D1 venu de masquees (masqué ou archivé) n'a pas de porte de mandat : le rendu ne la fabrique
 * jamais (404). Ses photos, ses documents et ses vidéos gardent la leur.
 */
async function bienProtege(env, chemin, request = null) {
  const statique = bienDe(chemin);
  const site = env.RENDU === "d1" ? siteRenduDe(env) : null;
  if (!site || statique) return statique;
  if (!ficheDe(chemin) && ![PREFIXE_PHOTOS, PREFIXE_DOCUMENTS, PREFIXE_VIDEOS].some((p) => chemin.startsWith(p))) return null;
  if (!ficheDe(chemin) && fichierLibre(chemin)) return null;
  const liste = await mesurer(request, "prives", () => privesDuSite(env, site, (request && avances.get(request)?.version) || null));
  if (!liste) return LISTE_INCONNUE;
  const nu = normalise(sansLangue(chemin));
  return liste.find((b) => (b.chemin === nu && !b.masquee) || b.photos.includes(chemin)) || null;
}

/** Le slug d'un bien protégé, tiré du chemin de sa fiche. */
function slugDe(bien) {
  return bien.chemin.split("/").pop();
}

async function motDePasseDe(env, bien) {
  return (await lireAcces(env)).biens[slugDe(bien)] || env[PREFIXE_VARIABLE + bien.cle] || "";
}

/** Un site public est ouvert, ou le visiteur a donné son mot de passe. */
async function porteOuverte(request, env) {
  if (!PORTE_SITE) return true;
  const porte = await lirePorte(env, PORTE_SITE);
  return !porte.actif || !!(await sessionSite(request, env));
}

/** Le site de Genève ouvert à tous par Greg (gestion/acces.mjs, lireOuverture). Jamais un site public. */
async function siteOuvert(env) {
  return !SITE_PUBLIC && await lireOuverture(env);
}

async function motDePasseSite(env) {
  return (await lireAcces(env)).site || env[VARIABLE_ACCES] || MOT_DE_PASSE_ACCES;
}

/** Une page du site, sans ce que Greg a caché d'un clic sur le cadenas (gestion/cadenas.mjs). */
async function page(request, env, url) {
  const slug = ficheDe(url.pathname);
  if (slug && (await mesurer(request, "caches", () => cachesDe(request, env))).has(slug)) return pageIntrouvable(env, url);
  // Le verrou des fiches : la fiche d'un bien, et ses documents, demandent son mot de passe.
  const verrou = slug || url.pathname.startsWith(PREFIXE_DOCUMENTS) ? await mesurer(request, "verrou", () => verrouDe(request, env)) : { actif: false };
  const verrouilles = !verrou.actif ? [] : slug ? [slug] : await bienDuDocument(env, url, url.pathname, slugsDuVerrou(verrou));
  if (verrouilles.length) {
    let fin = 0;
    for (const s of verrouilles) fin = Math.max(fin, await visite(request, env, s));
    if (!fin) return pageAcces(env, url, slug ? url.pathname : "/property/" + verrouilles[0], null, 401);
    return refermerA(prive(await fichier(request, env, url, { porteDuBien: true })), fin);
  }
  const reponse = await sansBiensCaches(await fichier(request, env, url), env, url, () => mesurer(request, "caches", () => cachesDe(request, env)));
  return marquerBiens(request, await marquerVerrou(request, reponse, env, url), env, url);
}

/** La page 404 du site, dans la langue demandée, avec les deux en-têtes que Pages posait sur la sienne. */
async function pageIntrouvable(env, url, cache = "no-store") {
  const r = await env.ASSETS.fetch(new Request(new URL(url.pathname.startsWith(PREFIXE_MIROIR + "/") ? "/en/404.html" : "/404.html", url)));
  return new Response(r.ok ? r.body : "Introuvable.", { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": cache,
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" } });
}

/** Les biens que ce visiteur a ouverts sous le verrou de ce site : { <slug>: fin } (secondes). Le cookie d'un bien
 *  (mp_bien_<slug>, ou celui de son ancien slug, gestion/renommes.mjs) vaut tant que sa visite dure (« ouverts »). */
async function visites(request, env, verrou) {
  const ouverts = {};
  for (const morceau of (request.headers.get("Cookie") || "").split(";")) {
    const [cle, ...reste] = morceau.trim().split("=");
    if (!cle.startsWith(PREFIXE_COOKIE_BIEN)) continue;
    const nom = cle.slice(PREFIXE_COOKIE_BIEN.length);
    const slug = RENOMMES[nom] || nom;
    const valeur = reste.join("=");
    let trouvee = null;
    for (const o of verrou.ouverts?.[slug] || []) {
      if (egaliteConstante(valeur, await sceau(env, cle, o.h))) { trouvee = o; break; }
    }
    if (trouvee) ouverts[slug] = Math.max(ouverts[slug] || 0, trouvee.fin);
  }
  return ouverts;
}

/** La fin de la visite de ce bien pour ce visiteur, ou 0. Un cookie que le verrou gardé en mémoire ne connaît pas encore
 *  (ouvert sur une autre instance il y a moins de dix secondes) est revu sur l'état frais. */
async function visite(request, env, slug) {
  const fin = (await visites(request, env, await lireVerrou(env, SITE_VERROU)))[slug];
  if (fin) return fin;
  const nom = (n) => (request.headers.get("Cookie") || "").includes(PREFIXE_COOKIE_BIEN + n + "=");
  if (!nom(slug) && !Object.entries(RENOMMES).some(([ancien, nouveau]) => nouveau === slug && nom(ancien))) return 0;
  return (await visites(request, env, await lireVerrou(env, SITE_VERROU, { frais: true })))[slug] || 0;
}

/** Les biens que ce visiteur a ouverts sous le verrou de ce site, verrou actif : [<slug>]. Un bien ouvert sur une
 *  autre instance il y a moins de dix secondes : l'état frais, comme pour la fiche. */
async function biensOuverts(request, env) {
  const verrou = await lireVerrou(env, SITE_VERROU);
  if (!verrou.actif) return [];
  const ouverts = Object.keys(await visites(request, env, verrou));
  if (ouverts.length || !(request.headers.get("Cookie") || "").includes(PREFIXE_COOKIE_BIEN)) return ouverts;
  return Object.keys(await visites(request, env, await lireVerrou(env, SITE_VERROU, { frais: true })));
}

/** Une photo ou une vidéo que peut voir qui a ouvert un bien sous le verrou : celles de ses biens ouverts (le
 *  manifeste, ou leur nom), et les fichiers communs du site (FICHIERS_DES_SITES, le fond de la page d'accès). Sa
 *  fiche n'en montre pas d'autre. Les photos des autres biens restent derrière la porte. */
async function fichierDUnBienOuvert(request, env, url) {
  const chemin = url.pathname;
  const ouverts = await biensOuverts(request, env);
  if (!ouverts.length) return false;
  const photo = chemin.startsWith(PREFIXE_PHOTOS);
  const nom = chemin.slice((photo ? PREFIXE_PHOTOS : PREFIXE_VIDEOS).length);
  if (LIBRES_PORTE.includes(chemin) || FICHIERS_DES_SITES.includes(nom)) return true;
  if (!NOM_PHOTO.test(nom)) return false;
  return biensDuFichier(await lireManifeste(env, url), photo ? "photos" : "videos", nom, ouverts).some((s) => ouverts.includes(s));
}

/** La fiche ouverte se referme d'elle-même à la fin de la visite (Greg, 22.11.2026 : « au bout de cinq minutes ») : la
 *  page se recharge et redemande le mot de passe. */
async function refermerA(reponse, fin) {
  if (!(reponse.headers.get("Content-Type") || "").includes("text/html")) return reponse;
  const reste = Math.max(1, fin - Math.floor(Date.now() / 1000)) * 1000;
  const script = `<script>setTimeout(function(){location.reload();},${reste});</script>`;
  const brut = await reponse.text();
  const html = /<\/body>/i.test(brut) ? brut.replace(/<\/body>/i, `${script}</body>`) : brut + script;
  const entetes = new Headers(reponse.headers);
  entetes.delete("Content-Length");
  return new Response(html, { status: reponse.status, headers: entetes });
}

// ─── Les biens par accès (Greg, 09.12.2026) ─────────────────────
//
// Cf. l'en-tête. Une règle par bien et par personne (gestion/personnes.mjs, regleDuBien) : "ouvert", ou
// { carte: "cadenas" | "masquee", flou, texte, mdp }.

const MANIFESTE = "/cadenas/biens.json";
const JETON_FICHE = /^(\/en)?\/property\/~([0-9a-f]{16})\/?$/;
const JETON_PHOTO = /^\/images\/~([0-9a-f]{16})$/;
const NOM_PHOTO = /^[^/~][^/]{0,299}$/;
let manifeste = null;
// Une lecture ratée du manifeste n'est retentée qu'après ce délai : pas une lecture par photo tant qu'il manque.
const RELIRE_MANIFESTE = 30 * 1000;
let manifesteRate = { jusqua: 0, valeur: null };

/** Les biens de ce site et leurs fichiers (cadenas/biens.json, posé par la construction, jamais servi) :
 *  { photos, videos, documents: Map <nom> → [<slug>], cartes: { <slug>: <nom> }, slugs, complet }. L'image de la carte
 *  est aussi parmi les photos. Lu et décodé une fois par isolat (314 Ko sur Marbella), jamais à chaque photo. Seule une
 *  lecture réussie est gardée : absent ou illisible, il est relu à la requête suivante, et rendu vide avec
 *  complet = false ; un fichier ne se rattache alors à un bien que par son nom (« <slug>-… » ou « <slug>.… »). Cet
 *  échec est gardé RELIRE_MANIFESTE, puis le fichier est relu. */
async function lireManifeste(env, url) {
  // RENDU=d1 : le manifeste de D1 (rendu/source.mjs), qui suit chaque écriture, jamais celui du déploiement.
  const siteD1 = env.RENDU === "d1" ? siteRenduDe(env) : null;
  if (siteD1) return lireManifesteD1(env, siteD1);
  if (manifeste) return manifeste;
  if (manifesteRate.valeur && Date.now() < manifesteRate.jusqua) return manifesteRate.valeur;
  let lu = null;
  try {
    const r = await env.ASSETS.fetch(new Request(new URL(MANIFESTE, url)));
    if (r.ok) lu = JSON.parse(await r.text());
    else console.error("biens.json", r.status);
  } catch (e) {
    console.error("biens.json", e.message);
  }
  const resultat = decoderManifeste(lu);
  if (resultat.complet) manifeste = resultat;
  else manifesteRate = { jusqua: Date.now() + RELIRE_MANIFESTE, valeur: resultat };
  return resultat;
}

// Le dernier manifeste lu dans D1 (l'objet que rend manifesteDe, gardé par version) et sa forme décodée.
let manifesteD1 = { brut: null, valeur: null, jusqua: 0 };

/** Le manifeste du site lu dans D1, décodé une fois par version. D1 ne répond pas : le dernier manifeste lu, sinon un
 *  manifeste vide (complet = false), comme un biens.json absent ; D1 n'est alors relu qu'après RELIRE_MANIFESTE. */
async function lireManifesteD1(env, site) {
  if (!manifesteD1.brut && manifesteD1.valeur && Date.now() < manifesteD1.jusqua) return manifesteD1.valeur;
  try {
    if (!env.ANNONCES) throw new Error("ANNONCES absent");
    const brut = await borneD1(manifesteDe(env.ANNONCES, site));
    if (brut !== manifesteD1.brut) manifesteD1 = { brut, valeur: decoderManifeste(brut), jusqua: 0 };
    return manifesteD1.valeur;
  } catch (e) {
    console.error("biens D1", e.message);
    if (manifesteD1.brut) return manifesteD1.valeur;
    manifesteD1 = { brut: null, valeur: decoderManifeste(null), jusqua: Date.now() + RELIRE_MANIFESTE };
    return manifesteD1.valeur;
  }
}

/** Le manifeste décodé (cf. lireManifeste) depuis sa forme JSON, ou vide (complet = false) s'il ne se lit pas. */
function decoderManifeste(lu) {
  const complet = !!lu && typeof lu === "object" && !Array.isArray(lu) && !!lu.photos && typeof lu.photos === "object";
  if (!complet) lu = {};
  const slugs = new Set(), cartes = {};
  const table = (brut) => {
    const m = new Map();
    for (const [nom, liste] of Object.entries(brut && typeof brut === "object" ? brut : {})) {
      const siens = (Array.isArray(liste) ? liste : []).filter((s) => /^[a-z0-9-]{1,120}$/.test(String(s)));
      if (NOM_PHOTO.test(nom) && siens.length) m.set(nom, siens);
      siens.forEach((s) => slugs.add(s));
    }
    return m;
  };
  const photos = table(lu.photos), videos = table(lu.videos), documents = table(lu.documents);
  for (const [slug, nom] of Object.entries(lu.cartes && typeof lu.cartes === "object" ? lu.cartes : {})) {
    if (/^[a-z0-9-]{1,120}$/.test(slug) && typeof nom === "string" && NOM_PHOTO.test(nom)) {
      cartes[slug] = nom;
      slugs.add(slug);
    }
  }
  return { photos, videos, documents, cartes, slugs, complet };
}

/** Les biens d'un fichier (genre : "photos", "videos" ou "documents") : ceux du manifeste, sinon le plus long slug
 *  connu (le manifeste, et `autres`) que suit « - » ou « . » au début de son nom : un fichier arrivé depuis le
 *  dernier déploiement. Un document de la gestion s'appelle « <slug>-<nom>-<4 signes>.pdf » (gestion/annonces.mjs,
 *  nomDocument) ; une vidéo, « <slug>.mp4 », « <slug>-video-… » ou un autre nom, que seul le manifeste connaît. */
function biensDuFichier(manif, genre, nom, autres = []) {
  const connus = manif[genre]?.get(nom);
  if (connus) return connus;
  let meilleur = "";
  for (const slug of [...manif.slugs, ...autres]) {
    if ((nom.startsWith(slug + "-") || nom.startsWith(slug + ".")) && slug.length > meilleur.length) meilleur = slug;
  }
  return meilleur ? [meilleur] : [];
}

/** Les biens que connaît le verrou d'un site (chacun y a l'empreinte de son mot de passe, brûlé ou non) : de quoi
 *  rattacher un document à son bien par son nom, même sans le manifeste. */
function slugsDuVerrou(verrou) {
  return [...new Set([...Object.keys(verrou.biens || {}), ...Object.keys(verrou.brules || {})])];
}

/** Les biens d'un document (/documents/<nom>), ou [] si ce n'est pas un document ou qu'on ne sait pas le rattacher. */
async function bienDuDocument(env, url, chemin, autres = []) {
  if (!chemin.startsWith(PREFIXE_DOCUMENTS)) return [];
  const nom = chemin.slice(PREFIXE_DOCUMENTS.length);
  if (!NOM_PHOTO.test(nom)) return [];
  return biensDuFichier(await lireManifeste(env, url), "documents", nom, autres);
}

/** La personne entrée sur ce site, quand c'est sa session qui l'admet et qu'elle a une liste de biens : { id, p }.
 *  Le mot de passe commun, un site ouvert à tous ou un site public sans porte : null, rien ne change. */
async function personneAListe(request, env) {
  if (!valeurCookie(request, COOKIE_PERSONNE)) return null;
  const session = await sessionSite(request, env);
  if (session?.nom !== COOKIE_PERSONNE) return null;
  const id = session.valeur.split(".")[0];
  const p = (await lirePersonnes(env)).personnes[id];
  return p?.biens ? { id, p } : null;
}

// Les jetons déjà calculés, par personne : { <jeton>: <slug> }. Les slugs d'un déploiement ne changent pas.
const jetonsCalcules = new Map();

/** Le bien d'un jeton de carte, pour cette personne seulement : parmi les biens du site et ceux de sa liste. */
async function slugDuJeton(env, url, qui, jeton) {
  const { slugs } = await lireManifeste(env, url);
  let table = jetonsCalcules.get(qui.id);
  if (!table) jetonsCalcules.set(qui.id, (table = { jetons: new Map(), vus: new Set() }));
  for (const slug of [...slugs, ...Object.keys(qui.p.biens.liste)]) {
    if (table.vus.has(slug)) continue;
    table.vus.add(slug);
    table.jetons.set(await jetonCarte(env, qui.id, slug), slug);
  }
  return table.jetons.get(jeton) || null;
}

/** La réponse à une requête de la personne qui touche un bien bloqué pour elle, ou null (le chemin habituel). */
async function biensDeLaPersonne(request, env, url) {
  const chemin = url.pathname;
  const jetonFiche = JETON_FICHE.exec(chemin);
  const jetonPhoto = JETON_PHOTO.exec(chemin);
  const fiche = ficheDe(chemin);
  const document = chemin.startsWith(PREFIXE_DOCUMENTS) ? chemin.slice(PREFIXE_DOCUMENTS.length) : null;
  // Les photos, et les vidéos des fiches (« <slug>.mp4 », « <slug>-video-… » ou un autre nom, gestion/videos.mjs).
  const genre = jetonPhoto ? "" : chemin.startsWith(PREFIXE_PHOTOS) ? "photos" : chemin.startsWith(PREFIXE_VIDEOS) ? "videos" : "";
  const nom = genre ? chemin.slice((genre === "photos" ? PREFIXE_PHOTOS : PREFIXE_VIDEOS).length) : "";
  const plan = chemin === "/sitemap.xml";
  if (!jetonFiche && !jetonPhoto && !fiche && !plan && !(document !== null && NOM_PHOTO.test(document)) && !NOM_PHOTO.test(nom)) return null;
  const qui = await personneAListe(request, env);
  if (!qui) return null;
  const sansCache = (reponse) => prive(reponse);
  const introuvablePrive = () => pageIntrouvable(env, url, "private, no-store");
  const liste = Object.keys(qui.p.biens.liste);

  // Le plan du site nomme chaque bien, masqué ou au texte caché : pas pour elle.
  if (plan) return introuvablePrive();

  // Une photo ou une vidéo : servie si l'un de ses biens l'est pour elle.
  if (genre) {
    if (LIBRES_PORTE.includes(chemin) || FICHIERS_DES_SITES.includes(nom)) return null;
    const manif = await lireManifeste(env, url);
    const siens = biensDuFichier(manif, genre, nom, liste);
    // Sans le manifeste, on ne sait pas de quel bien est ce fichier : refusé plutôt que servi.
    if (!siens.length) return manif.complet ? null : sansCache(await introuvablePrive());
    let exempte = false;
    for (const slug of siens) {
      const r = regleDuBien(qui.p, slug);
      if (r === "ouvert") return null;
      if ((genre === "photos" && r.carte === "cadenas" && !r.flou && r.texte && manif.cartes[slug] === nom)
        || (ouvreParMotDePasse(r) && await visite(request, env, slug))) exempte = true;
    }
    return sansCache(exempte ? await fichier(request, env, url) : await introuvablePrive());
  }

  // La photo de la carte, sous son jeton : la carte nette d'un bien au texte caché.
  if (jetonPhoto) {
    const slug = await slugDuJeton(env, url, qui, jetonPhoto[1]);
    const r = slug ? regleDuBien(qui.p, slug) : null;
    const carte = slug ? (await lireManifeste(env, url)).cartes[slug] : "";
    if (!r || !carte || (r !== "ouvert" && (r.carte !== "cadenas" || r.flou))) return sansCache(await introuvablePrive());
    const cible = new URL(PREFIXE_PHOTOS + carte, url);
    return sansCache(await fichier(new Request(cible, request), env, cible));
  }

  // La fiche, ou un document du bien (servi si l'un de ses biens est ouvert pour elle, ou ouvert par une visite).
  let slug;
  if (document !== null) {
    const manif = await lireManifeste(env, url);
    const siens = biensDuFichier(manif, "documents", document, liste);
    if (!siens.length) return manif.complet ? null : introuvablePrive();
    if (siens.some((s) => regleDuBien(qui.p, s) === "ouvert")) return null;
    slug = siens[0];
    for (const s of siens) if (ouvreParMotDePasse(regleDuBien(qui.p, s)) && await visite(request, env, s)) { slug = s; break; }
  } else {
    slug = jetonFiche ? await slugDuJeton(env, url, qui, jetonFiche[2]) : fiche;
  }
  if (!slug) return introuvablePrive();
  const r = regleDuBien(qui.p, slug);
  if (r === "ouvert") {
    // Rouvert depuis que la grille a été servie : le jeton mène à la fiche.
    if (jetonFiche) return new Response(null, { status: 302, headers: { Location: `${jetonFiche[1] || ""}/property/${slug}`, "Cache-Control": "private, no-store" } });
    return null;
  }
  // Un bien que Greg a caché pour tous reste introuvable, sous son jeton comme sous son slug.
  if ((await cachesDe(request, env)).has(slug)) return introuvablePrive();
  if (r.carte !== "cadenas") return introuvablePrive();
  const fin = ouvreParMotDePasse(r) ? await visite(request, env, slug) : 0;
  if (fin) {
    const cible = jetonFiche ? new URL(`${jetonFiche[1] || ""}/property/${slug}${url.search}`, url) : url;
    return refermerA(sansCache(await fichier(new Request(cible, request), env, cible)), fin);
  }
  // Le texte caché : le slug ne mène nulle part, comme pour une carte masquée ; la page « réservé » ne s'atteint que par
  // le jeton de la carte.
  if (!jetonFiche && !r.texte) return introuvablePrive();
  return pageAcces(env, url, document !== null ? "/property/" + slug : chemin, null, 401, "", { mdp: ouvreParMotDePasse(r) });
}

/** L'accueil vu par la personne : ses cartes masquées retirées, les autres bloquées marquées (data-bloque), leur
 *  photo floutée ou absente, leur texte et leur slug absents quand le texte est caché. */
async function marquerBiens(request, reponse, env, url) {
  if (reponse.status !== 200 || !/^(?:\/|\/index(?:\.html)?|\/en\/?|\/en\/index(?:\.html)?)$/.test(url.pathname)
    || !(reponse.headers.get("Content-Type") || "").includes("text/html")) return reponse;
  const qui = await personneAListe(request, env);
  if (!qui) return reponse;
  const flous = await lireFlous(env);
  const cles = {};
  const cartes = [];
  let html = await reponse.text();
  for (const m of html.matchAll(/<a\b[^>]*\bclass="mb-carte\b[^"]*"[^>]*>/g)) {
    const slug = (/\shref="property\/([a-z0-9-]+)"/.exec(m[0]) || [])[1];
    if (slug) cartes.push(slug);
  }
  const jetons = {};
  for (const slug of cartes) {
    const r = regleDuBien(qui.p, slug);
    if (r !== "ouvert" && r.carte === "cadenas" && !r.texte) jetons[slug] = await jetonCarte(env, qui.id, slug);
  }
  html = html.replace(/<a\b[^>]*\bclass="mb-carte\b[^"]*"[^>]*>[\s\S]*?<\/a>/g, (carte) => {
    let ouverture = carte.slice(0, carte.indexOf(">") + 1);
    const slug = (/\shref="property\/([a-z0-9-]+)"/.exec(ouverture) || [])[1];
    const r = slug ? regleDuBien(qui.p, slug) : "ouvert";
    if (r === "ouvert") return carte;
    if (r.carte !== "cadenas") return "";
    let corps = carte.slice(ouverture.length);
    const jeton = jetons[slug];
    cles[slug] = jeton ? "~" + jeton : slug;
    // Une carte que rien n'ouvre pour elle ne se suit pas : ni au clavier, ni pour un lecteur d'écran.
    ouverture = ouverture.replace(/^<a\b/, ouvreParMotDePasse(r) ? '<a data-bloque="mdp"' : '<a data-bloque="" aria-disabled="true" tabindex="-1"');
    if (jeton) {
      ouverture = ouverture.replace(` href="property/${slug}"`, ` href="property/~${jeton}"`)
        .replace(/\sdata-cherche="[^"]*"/, ' data-cherche=""').replace(/\sdata-(?:prix|loyer)="[^"]*"/g, "");
      corps = corps.replace(/<h2 class="mb-titre\b[^"]*">[\s\S]*?<\/h2>/, "").replace(/<div class="mb-ligne">[\s\S]*?<\/div>/, "");
    }
    corps = corps.replace(/<img\b[^>]*>/, (img) => {
      if (r.flou) {
        const nom = (/\ssrc="\/?images\/([^"]+)"/.exec(img) || [])[1] || "";
        const vignette = flous[nom];
        return vignette ? `<img class="mb-flou" src="${vignette}" alt="" decoding="async"/>` : "";
      }
      if (!jeton) return img;
      return img.replace(/\ssrc="(\/?)images\/[^"]*"/, ` src="$1images/~${jeton}"`).replace(/\salt="[^"]*"/, ' alt=""');
    });
    return ouverture + corps;
  });
  // Les visites ouvertes : celles de tous les biens sous le verrou du site, et celles des biens réservés à cette
  // personne, sous la clé de leur carte (le slug ou le jeton).
  const verrou = await mesurer(request, "verrou", () => verrouDe(request, env));
  const ouverts = Object.entries(await visites(request, env, verrou)).flatMap(([slug, fin]) => {
    if (!/^[a-z0-9-]+$/.test(slug)) return [];
    const r = regleDuBien(qui.p, slug);
    if (r === "ouvert") return verrou.actif ? [`${slug}:${fin}`] : [];
    return ouvreParMotDePasse(r) && cles[slug] ? [`${cles[slug]}:${fin}`] : [];
  });
  html = html.replace(/<div class="mb-grille"([^>]*)>/, (tout, attributs) =>
    `<div class="mb-grille"${attributs.replace(/\sdata-ouverts="[^"]*"/, "")} data-ouverts="${ouverts.join(" ")}">`);
  const entetes = new Headers(reponse.headers);
  entetes.delete("Content-Length");
  entetes.delete("ETag");
  entetes.set("Cache-Control", "private, no-store");
  return new Response(html, { status: 200, headers: entetes });
}

/** L'accueil d'un site verrouillé : la grille le sait (data-verrou), le cadenas de chaque carte se ferme. */
async function marquerVerrou(request, reponse, env, url) {
  if (reponse.status !== 200 || !/^(?:\/|\/index(?:\.html)?|\/en\/?|\/en\/index(?:\.html)?)$/.test(url.pathname)
    || !(reponse.headers.get("Content-Type") || "").includes("text/html")) return reponse;
  const verrou = await mesurer(request, "verrou", () => verrouDe(request, env));
  if (!verrou.actif) return reponse;
  // Les biens que ce visiteur a ouverts, et la fin de chaque visite : leur carte mène droit à la fiche jusque-là.
  const ouverts = Object.entries(await visites(request, env, verrou)).filter(([slug]) => /^[a-z0-9-]+$/.test(slug)).map(([slug, fin]) => `${slug}:${fin}`);
  const html = (await reponse.text()).replace('<div class="mb-grille"', `<div class="mb-grille" data-verrou="" data-ouverts="${ouverts.join(" ")}"`);
  const entetes = new Headers(reponse.headers);
  entetes.delete("Content-Length");
  entetes.delete("ETag");
  entetes.set("Cache-Control", "no-cache");
  return new Response(html, { status: 200, headers: entetes });
}

// ─── Les photos stockées dans R2 ─────────────────────────────────
//
// Les photos des catalogues partenaires (Marbella : 4 789 fichiers, 1,5 Go)
// ne sont pas dans le dépôt : elles vivent dans le bucket R2
// « fourseasonsproperties-photos », lié au projet Pages sous le nom PHOTOS, et
// D1 en tient la liste (photos-r2.txt). Leur adresse ne change
// pas — /images/<fichier> — et elles passent par les mêmes portes que les
// autres : on ne va les chercher qu'une fois le visiteur admis, et seulement
// si le fichier n'est pas dans le site déployé.
const PREFIXE_PHOTOS = "/images/";
// Les documents déposés depuis la gestion ou par Alix (PDF, photos, Word,
// Excel, PowerPoint) suivent le même chemin : rangés dans R2 sous
// « documents/<fichier> », servis sous /documents/<fichier>, derrière les mêmes
// portes que la fiche du bien. Les pièces internes (« interne/<slug>/… ») ne
// se servent jamais : le « / » d'un nom est refusé.
const PREFIXE_DOCUMENTS = "/documents/";
// Les vidéos déposées par Alix : rangées sous « videos/<fichier> », servies
// sous /videos/<fichier>, par morceaux (Range) pour qu'on puisse avancer dans
// la lecture, sur iPhone surtout.
const PREFIXE_VIDEOS = "/videos/";

/** Le fichier du chemin. porteDuBien : la requête a passé la porte de son bien (son mot de passe, ou le verrou des
 *  fiches) ; seule elle reçoit la fiche d'un mandat hors marché fabriquée depuis D1 (pageRendue). */
async function fichier(request, env, url, { porteDuBien = false } = {}) {
  const rendue = await pageRendue(request, env, url, { porteDuBien });
  if (rendue) return rendue;
  const reponse = await env.ASSETS.fetch(request);
  const document = url.pathname.startsWith(PREFIXE_DOCUMENTS);
  const video = url.pathname.startsWith(PREFIXE_VIDEOS);
  if (reponse.status !== 404 || !env.PHOTOS || !(document || video || url.pathname.startsWith(PREFIXE_PHOTOS))) {
    return reponse;
  }
  const prefixe = document ? PREFIXE_DOCUMENTS : video ? PREFIXE_VIDEOS : PREFIXE_PHOTOS;
  const nom = decodeURIComponent(url.pathname.slice(prefixe.length));
  if (!nom || nom.includes("/")) return reponse;
  const cle = document ? "documents/" + nom : video ? "videos/" + nom : nom;
  const morceau = video && request.headers.has("Range");
  const objet = await env.PHOTOS.get(cle, morceau ? { range: request.headers } : undefined);
  if (!objet) return reponse;
  const entetes = new Headers();
  objet.writeHttpMetadata(entetes);
  entetes.set("ETag", objet.httpEtag);
  if (!entetes.has("Content-Type")) entetes.set("Content-Type", document ? "application/pdf" : video ? "video/mp4" : "image/jpeg");
  // Un PDF ou une image s'ouvre dans le navigateur, sous son nom ; un fichier Word, Excel, PowerPoint ou HEIC se
  // télécharge (Greg, 10.12.2026). Le type est celui posé à l'envoi, jamais deviné par le navigateur.
  if (document) {
    const affiche = /\.(pdf|jpe?g|png|webp)$/i.test(nom);
    entetes.set("Content-Disposition", `${affiche ? "inline" : "attachment"}; filename="${nom.replace(/"/g, "")}"`);
    entetes.set("X-Content-Type-Options", "nosniff");
  }
  if (!video) return new Response(request.method === "HEAD" ? null : objet.body, { headers: entetes });
  entetes.set("Accept-Ranges", "bytes");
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

// ─── Les pages fabriquées depuis D1 ──────────────────────────────
//
// RENDU=d1 (variable du projet) : l'accueil, les fiches et le plan du site sont fabriqués depuis D1 (rendu/servir.mjs),
// jamais lus dans le déploiement ; un fichier property/<slug>.html qui y traîne n'est plus servi. Sans la variable, ou
// RENDU=statique, le worker sert les fichiers du déploiement, comme avant. Seules les pages passent par ici : les
// portes, plus haut, restent les mêmes. La fiche d'un mandat hors marché ne sort que par la porte de son bien : venue
// d'ailleurs (la liste des biens privés n'a pas pu être lue), elle rend 503.

const DOSSIER_RENDU = "/rendu/";
const HABILLAGES = {
  "accueil.fr": HABILLAGE_ACCUEIL_FR,
  "accueil.en": HABILLAGE_ACCUEIL_EN,
  "fiche.fr": HABILLAGE_FICHE_FR,
  "fiche.en": HABILLAGE_FICHE_EN,
};
// Les autres adresses d'une page du rendu (/property/<slug>.html, /index.html…) : RENDU=d1 y sert la page de D1, ou y
// renvoie, jamais la copie qui reste dans le déploiement.
const ACCUEILS_DU_RENDU = { "/index": "/", "/index.html": "/", "/en": "/en/", "/en/index": "/en/", "/en/index.html": "/en/" };

// La description du site pour le rendu (SiteRendu, rendu/servir.mjs), composée une fois par isolat depuis site.mjs
// et rendu/empreintes.mjs, que scripts/preparer-site.mjs écrit au déploiement : les empreintes « ?v= », l'aperçu
// versionné, les chemins renommés et le taux de repli. Le taux et les communes traduites se lisent dans D1, à la
// requête (rendu/servir.mjs) ; le taux de repli sert quand D1 n'en a pas.
let siteRendu = null;
function siteRenduDe(env) {
  return (siteRendu ??= composerSiteRendu(SITE, CLIENT, {
    taux: DEPLOIEMENT.taux,
    empreintes: DEPLOIEMENT.empreintes,
    apercu: DEPLOIEMENT.apercu,
    chemins: DEPLOIEMENT.chemins,
  }));
}

/** Ce que la page du mot de passe montre avant lui, servi sans mot de passe : la vidéo de bienvenue (et son
 *  affiche) d'un site à porte, sinon sa photo de fond (fond_porte) ; pour le site principal, les vidéos de son fond. */
function libresDeLaPorte(site) {
  const b = site.bienvenue;
  const f = site.fond_porte;
  if (site.porte === true) {
    if (b && b.video) return [`/videos/${b.video}`, `/videos/${b.video_mobile}`, `/images/${b.affiche}`];
    return typeof f === "string" && f ? [`/images/${f}`] : [];
  }
  return f && typeof f === "object" && f.video ? [`/videos/${f.video}`, `/videos/${f.video_mobile}`] : [];
}

// Une lecture de D1 bornée à DELAI_D1 : au-delà, elle compte comme une panne.
function borneD1(promesse) {
  let minuteur;
  const delai = new Promise((_, refuser) => {
    minuteur = setTimeout(() => refuser(new Error(`D1 : pas de réponse en ${DELAI_D1} ms`)), DELAI_D1);
  });
  return Promise.race([promesse, delai]).finally(() => clearTimeout(minuteur));
}

/** La page du chemin fabriquée depuis D1, ou null : le fichier du déploiement, comme avant. Une fiche qui n'est pas
 *  du site (supprimée, masquée, sans photo) : la page 404 du site. La fiche d'un mandat hors marché (marquée
 *  « x-rendu-prive » par servirPage) : servie à porteDuBien seulement, sans la marque ; sinon 503, sans un mot. */
async function pageRendue(request, env, url, { porteDuBien = false } = {}) {
  if (env.RENDU !== "d1") return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const slug = ficheDe(url.pathname);
  const propre = slug ? `${url.pathname.startsWith(PREFIXE_MIROIR + "/") ? PREFIXE_MIROIR : ""}/property/${slug}` : ACCUEILS_DU_RENDU[url.pathname];
  if (!routeDe(url.pathname) && !(propre && routeDe(propre))) return null;
  const site = siteRenduDe(env);
  if (!site) return null;
  let cible = url;
  if (!routeDe(url.pathname)) {
    // /property/<slug>.html, /index.html : la page elle-même, dans le même dossier ; /property/<slug>/, /en : renvoyées.
    const dossier = (chemin) => chemin.slice(0, chemin.lastIndexOf("/"));
    if (dossier(url.pathname) !== dossier(propre)) {
      return new Response(null, { status: 308, headers: { Location: propre + url.search,
        "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" } });
    }
    cible = new URL(propre + url.search, url);
  }
  // La version lancée d'avance ne vaut que pour le chemin qu'elle vise (lancerLectures : les chemins du rendu seuls).
  const version = cible === url ? avances.get(request)?.version ?? null : null;
  const reponse = await servirPage(request, env, cible, site, { habillages: HABILLAGES, version });
  if (!reponse) return null;
  // Hors de sa porte, la fiche d'un mandat hors marché rend 503 sans minutage : rien n'y dit qu'elle existe.
  if (reponse.headers.get("x-rendu-prive") === "1" && !porteDuBien) return indisponible();
  // Une fiche absente de D1 rend le 404 sans minutage, comme celle que le cadenas cache (page()) : hors panne, les
  // deux sont impossibles à distinguer. Pendant une panne de D1, non : la fiche cachée par le cadenas rend toujours
  // 404 (R2), l'adresse inexistante 503 (le rendu n'a ni D1 ni copie).
  if (reponse.headers.get("x-rendu") === "absent") return pageIntrouvable(env, url);
  const mesures = chronos.get(request);
  if (mesures) mesures.rendu = reponse.headers.get("Server-Timing");
  if (reponse.headers.get("x-rendu-prive") !== "1") return reponse;
  const entetes = new Headers(reponse.headers);
  entetes.delete("x-rendu-prive");
  return new Response(reponse.body, { status: reponse.status, headers: entetes });
}

// Un lien temporaire vers une vidéo ou une photo, pour WhatsApp : Alix le signe
// avec la clé partagée (GESTION_ALIX_CLE), Meta va chercher le fichier, et le
// lien ne vaut que deux heures, pour ce seul fichier et ce seul genre
// (« video » ou « photo »). ?jeton=<échéance>.<signature>
const DUREE_JETON = 2 * 3600;

async function jetonValide(env, genre, nom, jeton) {
  const cle = String(env.GESTION_ALIX_CLE || "");
  const [echeance, signature] = String(jeton || "").split(".");
  const fin = Number(echeance);
  const maintenant = Math.floor(Date.now() / 1000);
  if (cle.length < 32 || !signature || !Number.isInteger(fin) || fin < maintenant || fin > maintenant + DUREE_JETON) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(cle), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const octets = signature.match(/^[0-9a-f]{64}$/) ? Uint8Array.from(signature.match(/../g), (h) => parseInt(h, 16)) : null;
  return !!octets && crypto.subtle.verify("HMAC", k, octets, new TextEncoder().encode(`${genre}:${nom}:${fin}`));
}

/** Une réponse qui ne doit stagner ni dans un cache partagé, ni dans un proxy
 *  d'entreprise, ni dans l'index d'un moteur : elle est privée par construction. */
function prive(reponse) {
  const entetes = new Headers(reponse.headers);
  entetes.set("Cache-Control", "private, no-store");
  entetes.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return new Response(reponse.body, { status: reponse.status, headers: entetes });
}

/** Une photo servie à un visiteur admis reste une heure dans son navigateur (Julien, 15.12.2026) : en no-store,
 *  l'accueil retéléchargeait ses quelque 120 photos à chaque retour, chacune repassant par le worker et R2. Toujours
 *  « private » : aucun cache partagé ne la garde. Les pages, les refus et les autres fichiers restent en no-store. */
function photoEnCache(reponse, url) {
  if (reponse.status !== 200 || !url.pathname.startsWith(PREFIXE_PHOTOS)
    || !(reponse.headers.get("Content-Type") || "").startsWith("image/")) return reponse;
  const entetes = new Headers(reponse.headers);
  entetes.set("Cache-Control", "private, max-age=3600");
  return new Response(reponse.body, { status: reponse.status, headers: entetes });
}

/** Un cookie par bien : déverrouiller un mandat n'en ouvre aucun autre. */
function nomCookie(bien) {
  return "mp_offmarket_" + bien.cle.toLowerCase();
}

async function traiteConnexion(request, env, url, ctx) {
  const form = await request.formData();
  const saisi = String(form.get("pass") || "");
  const identifiant = String(form.get("identifiant") || "").trim();
  // `path` est réinjecté par pageAcces() ; on n'accepte qu'un chemin interne,
  // sinon la passerelle deviendrait une redirection ouverte.
  const brut = String(form.get("path") || "/");
  const destination = /^\/[^/\\]/.test(brut) ? brut : "/";

  // Un seul formulaire pour deux portes : celle d'un bien quand le chemin
  // demandé en désigne un, celle du site sinon. Deux mots de passe, deux
  // cookies — l'un n'ouvre jamais ce que garde l'autre.
  const bien = await bienProtege(env, destination);
  if (bien === LISTE_INCONNUE) return indisponible();
  // La fiche d'un bien bloqué pour la personne entrée (biens par accès) : { slug, regle }, le verrou du site actif ou non.
  const reservee = bien ? null : await bienReserve(request, env, url, destination);
  // Le champ posé sur la carte (js/myproperties-cadenas.js, Greg, 22.11.2026) demande une réponse JSON : le
  // visiteur reste sur la grille tant que le mot de passe n'est pas le bon.
  const enJson = (request.headers.get("Accept") || "").includes("application/json");
  const refus = (message, statut) => enJson
    ? new Response(JSON.stringify({ erreur: message }), { status: statut, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } })
    : pageAcces(env, url, destination, message, statut, "", reservee ? { mdp: ouvreParMotDePasse(reservee.regle) } : null);
  // Une fiche introuvable pour elle (carte masquée, bien caché pour tous, texte caché demandé par son slug) : refusé
  // avant de vérifier le mot de passe, qui n'est donc ni compté ni brûlé.
  if (reservee && reservee.introuvable) {
    return enJson ? refus("Mot de passe incorrect.", 401) : pageIntrouvable(env, url, "private, no-store");
  }
  // La fiche d'un bien sous le verrou de son site : seule l'empreinte de son mot de passe est connue. Sans verrou,
  // une fiche demande le mot de passe du site, compté plus bas (genre « site »).
  const verrou = !bien && !reservee && ficheDe(destination) ? await lireVerrou(env, SITE_VERROU) : { actif: false };
  // Un bien réservé à cette personne se vérifie de même, que le verrou du site soit actif ou non.
  const verrouille = reservee ? reservee.slug : verrou.actif && ficheDe(destination);
  // Les mots de passe des biens sont courts : dix échecs en quinze minutes ferment leur porte à ce visiteur.
  // L'essai est compté avant d'être vérifié (gestion/essais.mjs) et rendu s'il n'était pas un échec.
  let essai = null;
  if (bien || verrouille) {
    essai = await reserverEssai(request, env, "bien");
    if (!essai) return refus("Trop d'essais. Réessayez plus tard.", 429);
  }
  // Rien ne l'ouvre pour elle : refusé, même avec le bon mot de passe du verrou.
  if (reservee && !ouvreParMotDePasse(reservee.regle)) return refus("Mot de passe incorrect.", 401);
  if (verrouille) {
    // L'état frais : un mot de passe déjà brûlé ailleurs ne doit pas resservir.
    const frais = await lireVerrou(env, SITE_VERROU, { frais: true });
    const attendu = frais.biens[verrouille] || "";
    if (!attendu || !egaliteConstante(await empreinte(saisi), attendu)) return refus("Mot de passe incorrect.", 401);
    await libererEssai(env, essai);
    // Il sert une fois (Greg, 22.11.2026) : brûlé, il ouvre le bien cinq minutes ; la gestion en donnera un neuf.
    const fin = await brulerCle(env, SITE_VERROU, verrouille, attendu);
    if (!fin) return refus("Mot de passe incorrect.", 401);
    const biscuit = `${PREFIXE_COOKIE_BIEN}${verrouille}=${await sceau(env, PREFIXE_COOKIE_BIEN + verrouille, attendu)}; Path=/; Max-Age=${fin - Math.floor(Date.now() / 1000)}; HttpOnly; Secure; SameSite=Lax`;
    if (enJson) {
      return new Response(JSON.stringify({ ok: true, destination, fin }), {
        headers: { "Content-Type": "application/json; charset=utf-8", "Set-Cookie": biscuit, "Cache-Control": "no-store" },
      });
    }
    return new Response(null, { status: 303, headers: { Location: destination, "Set-Cookie": biscuit, "Cache-Control": "no-store" } });
  }
  // Un site ouvert (public, ou Genève ouvert par Greg) : rien à saisir, le visiteur va à sa page.
  const porteSite = !bien && SITE_PUBLIC && PORTE_SITE ? await lirePorte(env, PORTE_SITE) : { actif: false };
  if (!bien && (SITE_PUBLIC ? !porteSite.actif : await siteOuvert(env))) return new Response(null, { status: 303, headers: { Location: destination } });
  // Une personne, son identifiant et son mot de passe (gestion/personnes.mjs), avec ACCES_SECRET seulement. Ses essais
  // sont comptés à part de ceux des biens (dans D1, gestion/compteurs.mjs), avant d'être vérifiés : cinq échecs en
  // quinze minutes sur un identifiant depuis une adresse (un /64 en IPv6), ou dix depuis une adresse, ferment la porte
  // des identifiants à cette paire ou à cette adresse ; un identifiant qui échoue souvent est ralenti, jamais fermé.
  // Chaque entrée est notée (combien, quand, sur quel site) et Greg en est prévenu (une fois par dix minutes et par
  // site) ; ni le compte ni l'avis ne retardent l'entrée, et leur échec ne l'empêche jamais. Un identifiant suivi du mot de passe commun du site ouvre
  // encore, tant que Greg ne l'a pas coupé : c'est le secours.
  if (!bien && identifiant && accesNominatifs(env)) {
    const enFond = (promesse) => (ctx?.waitUntil ? ctx.waitUntil(promesse) : promesse);
    const essaiPersonne = await reserverEssaiPersonne(request, env, identifiant);
    if (!essaiPersonne) return pageAcces(env, url, destination, "Trop d'essais. Réessayez plus tard.", 429, identifiant);
    const personne = await connecterPersonne(env, SITE_VERROU, identifiant, saisi);
    if (!personne.jeton) {
      // Le mot de passe commun derrière un identifiant se compte comme sans identifiant (genre « site ») : ce champ
      // ne donne pas dix essais de plus. Saisie fermée à cette adresse : il n'est pas même vérifié.
      essai = await reserverEssai(request, env, "site");
      const commun = !!essai && await motCommunCorrect(env, saisi, porteSite);
      // Le bon mot de passe d'un accès qui n'ouvre pas ce site (autre site, expiré, révoqué), ou le mot de passe
      // commun : ce n'est pas un mot de passe refusé. L'essai ne compte pas, Greg n'est pas prévenu.
      if (commun || personne.bon) await libererEssaiPersonne(env, essaiPersonne);
      if (!commun) {
        if (personne.bon) await libererEssai(env, essai);
        if (!personne.bon) {
          const echecs = await noterEchecPersonne(env, essaiPersonne);
          // Au troisième échec sur un identifiant qui existe, toutes adresses confondues : Greg est prévenu, une fois
          // par fenêtre, si l'échec a bien été écrit.
          if (personne.id && echecs === ECHECS_AVIS) await enFond(prevenir(env, { evenement: "echecs", id: personne.id, site: SITE_VERROU, echecs }));
        }
        return pageAcces(env, url, destination, "Identifiant ou mot de passe incorrect.", 401, identifiant);
      }
      // Le mot de passe commun : la suite, comme sans identifiant.
    } else {
      await enFond(libererEssaiPersonne(env, essaiPersonne));
      await enFond(Promise.all([
        noterConnexion(env, personne.id, SITE_VERROU),
        prevenirConnexion(env, personne.id, SITE_VERROU),
        veillerEcheances(env, SITE_VERROU),
      ]));
      return new Response(null, {
        status: 303,
        headers: {
          Location: destination,
          "Set-Cookie": `${COOKIE_PERSONNE}=${personne.jeton}; Path=/; Max-Age=${sansDeconnexion(personne.id) ? DUREE_SANS_FIN : DUREE_ACCES}; HttpOnly; Secure; SameSite=Lax`,
          "Cache-Control": "no-store",
        },
      });
    }
  }
  // Le mot de passe commun du site, coupé par Greg une fois les accès nominatifs en usage : il n'ouvre plus rien.
  if (!bien && !(await motCommunActif(env, SITE_VERROU))) {
    return pageAcces(env, url, destination, "Identifiant ou mot de passe incorrect.", 401);
  }
  // Le mot de passe commun du site et la porte d'un site public : dix échecs en quinze minutes ferment la saisie à
  // cette adresse (relecture de sécurité du 23.12.2026 ; ils n'étaient pas comptés).
  if (!bien && !essai) {
    essai = await reserverEssai(request, env, "site");
    if (!essai) return pageAcces(env, url, destination, "Trop d'essais. Réessayez plus tard.", 429);
  }
  // La porte d'un site public : seule l'empreinte du mot de passe est connue.
  if (!bien && SITE_PUBLIC) {
    const porte = porteSite;
    if (!egaliteConstante(await empreinte(saisi), porte.empreinte)) {
      return pageAcces(env, url, destination, "Mot de passe incorrect.", 401);
    }
    await libererEssai(env, essai);
    return new Response(null, {
      status: 303,
      headers: {
        Location: destination,
        "Set-Cookie": `${COOKIE_PORTE}=${await sceau(env, COOKIE_PORTE, porte.empreinte)}; Path=/; Max-Age=${DUREE_ACCES}; HttpOnly; Secure; SameSite=Lax`,
        "Cache-Control": "no-store",
      },
    });
  }
  const motDePasse = bien ? await motDePasseDe(env, bien) : await motDePasseSite(env);
  const cookie = bien ? nomCookie(bien) : COOKIE_ACCES;
  const duree = bien ? DUREE_COOKIE : DUREE_ACCES;

  if (!motDePasse || !egaliteConstante(saisi, motDePasse)) {
    return pageAcces(env, url, destination, "Mot de passe incorrect.", 401);
  }
  await libererEssai(env, essai);
  return new Response(null, {
    status: 303,
    headers: {
      Location: destination,
      "Set-Cookie":
        `${cookie}=${await sceau(env, cookie, await sha256(motDePasse))}; Path=/;` +
        ` Max-Age=${duree}; HttpOnly; Secure; SameSite=Lax`,
      "Cache-Control": "no-store",
    },
  });
}

/** La fiche visée par /__acces (son slug, ou le jeton de sa carte), quand elle est bloquée pour la personne entrée :
 *  { slug, regle, introuvable }, sinon null. introuvable : sa fiche répond 404 pour elle (biensDeLaPersonne), carte
 *  masquée, bien caché pour tous par Greg, ou bien au texte caché demandé par son slug et non par son jeton. */
async function bienReserve(request, env, url, destination) {
  const jeton = JETON_FICHE.exec(destination);
  if (!jeton && !ficheDe(destination)) return null;
  const qui = await personneAListe(request, env);
  if (!qui) return null;
  const slug = jeton ? await slugDuJeton(env, url, qui, jeton[2]) : ficheDe(destination);
  const regle = slug ? regleDuBien(qui.p, slug) : "ouvert";
  if (regle === "ouvert") return null;
  const introuvable = regle.carte !== "cadenas" || (!jeton && !regle.texte) || (await lireCaches(env)).has(slug);
  return { slug, regle, introuvable };
}

/** Le mot de passe commun du site, s'il ouvre encore et que c'est lui qui est saisi (la porte d'un site public, ou
 *  celui de Genève). */
async function motCommunCorrect(env, saisi, porteSite) {
  if (!(await motCommunActif(env, SITE_VERROU))) return false;
  if (SITE_PUBLIC) return !!porteSite?.empreinte && egaliteConstante(await empreinte(saisi), porteSite.empreinte);
  const motDePasse = await motDePasseSite(env);
  return !!motDePasse && egaliteConstante(saisi, motDePasse);
}

async function cookieValide(request, env, nom, motDePasse) {
  return cookieEgal(request, nom, await sceau(env, nom, await sha256(motDePasse)));
}

// La valeur d'un cookie d'accès (mandat hors marché, mot de passe commun, porte, visite d'un bien) : le HMAC
// (ACCES_SECRET) de son nom et de l'empreinte du mot de passe, plus l'empreinte seule (relecture de sécurité du
// 23.12.2026). Avec l'empreinte seule, quiconque essayait des mots de passe en forgeant le cookie n'était jamais
// compté ; scellée, la valeur ne se calcule plus sans le secret du serveur. Changer le mot de passe ferme toujours
// les cookies déjà posés. Sans ACCES_SECRET (32 caractères au moins) : l'empreinte seule, comme avant, et c'est noté.
let ditSansSceau = false;
async function sceau(env, nom, valeur) {
  const secret = String(env?.ACCES_SECRET || "");
  if (secret.length < 32) {
    if (!ditSansSceau) { ditSansSceau = true; console.error("cookies d'accès : ACCES_SECRET absent, valeurs non scellées"); }
    return valeur;
  }
  return hmacHex(`cookie:${nom}:${valeur}`, secret);
}

/** La valeur du cookie `nom`, ou "". */
function valeurCookie(request, nom) {
  for (const morceau of (request.headers.get("Cookie") || "").split(";")) {
    const [cle, ...reste] = morceau.trim().split("=");
    if (cle === nom) return reste.join("=");
  }
  return "";
}

/** Le cookie `nom` vaut exactement `attendu` (le sceau de l'empreinte d'un mot de passe). */
async function cookieEgal(request, nom, attendu) {
  const entete = request.headers.get("Cookie") || "";
  for (const morceau of entete.split(";")) {
    const [cle, ...reste] = morceau.trim().split("=");
    if (cle === nom) {
      return !!attendu && egaliteConstante(reste.join("="), attendu);
    }
  }
  return false;
}

// ─── La page de saisie ───────────────────────────────────────────

/** `reserve` : la fiche d'un bien bloqué pour la personne entrée (biens par accès) : { mdp }, le champ du mot de passe
 *  du bien seulement si ce mot de passe l'ouvre pour elle ; jamais celui de l'identifiant. */
async function pageAcces(env, url, destination, erreur, statut, identifiant = "", reserve = null) {
  // On sert le 401.html du site — déjà mis en page et traduit — plutôt qu'un
  // écran ad hoc : le visiteur reste dans la charte. Et dans sa langue : qui
  // demande une page anglaise reçoit la page d'accès anglaise.
  const anglais =
    destination === PREFIXE_MIROIR || destination.startsWith(PREFIXE_MIROIR + "/");
  const base = anglais ? PREFIXE_MIROIR + "/" : "/";
  const reponse = await env.ASSETS.fetch(new Request(new URL(base + "401.html", url)));
  let html = await reponse.text();

  // La page est écrite pour être servie depuis la racine ; le worker la rend à
  // l'URL demandée — /property/…, /blog/… — où ses chemins relatifs ne mènent
  // nulle part. Sans cette reprise, l'écran d'accès s'affiche nu : ni feuille de
  // style, ni logo, ni cadenas, et une navigation qui pointe à côté.
  html = absolutise(html, new URL(base, url));

  const bienVise = await bienProtege(env, destination);
  if (bienVise === LISTE_INCONNUE) return indisponible();
  const slugVerrou = !bienVise && ficheDe(destination);
  if (reserve && !reserve.mdp) {
    // Rien ne l'ouvre pour elle : la phrase de la page (scripts/myproperties_page_acces.py, en anglais sur les trois
    // sites) dit seulement que le bien est réservé, sans champ à remplir.
    html = html.replace(/(<h1 class="ac-phrase">)[\s\S]*?(<\/h1>)/, (tout, avant, apres) => avant + "This property is reserved." + apres)
      .replace(/<label[^>]*\bfor="pass"[^>]*>[\s\S]*?<\/label>/, "")
      .replace(/<input\b[^>]*\bid="pass"[^>]*>/, "")
      .replace(/<input\b[^>]*\btype="submit"[^>]*>/, "");
  } else if (reserve || (slugVerrou && (await lireVerrou(env, SITE_VERROU)).actif)) {
    html = remplaceIntro(html, anglais ? INTRO_BIEN_EN : INTRO_BIEN_FR);
    // La page des trois sites, en anglais, n'a pas d'accroche : son étiquette dit que c'est le mot de passe du bien.
    html = html.replace('<label for="pass">Password</label>', '<label for="pass">Password for this property</label>');
  } else if (!bienVise) {
    html = remplaceIntro(html, anglais ? INTRO_SITE_EN : INTRO_SITE_FR);
    // La porte du site, quand au moins une personne y a son accès : l'identifiant avant le mot de passe. Vide, le mot
    // de passe commun ouvre encore, tant que Greg ne l'a pas coupé ; coupé, l'identifiant est demandé.
    // Après une erreur, l'identifiant saisi reste dans son champ.
    if (await personnesDuSite(env, SITE_VERROU)) html = ajouteIdentifiant(html, !(await motCommunActif(env, SITE_VERROU)), identifiant);
  }

  html = remplace(
    html,
    /value="__chemin__"/,
    `value="${echappe(destination)}"`,
  );
  if (erreur) {
    // La page du mot de passe du .ch est en anglais seulement (Greg, 14.11.2026) :
    // son refus aussi.
    const pageAnglaise = anglais || /<html[^>]*\slang="en"/.test(html);
    html = injecteErreur(html, (pageAnglaise && ERREURS_EN[erreur]) || erreur);
  }
  return new Response(html, {
    status: statut,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": reserve ? "private, no-store" : "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

// ─── Les retouches de la page d'accès ────────────────────────────

const ERREURS_EN = {
  "Mot de passe incorrect.": "Incorrect password.",
  "Accès non configuré.": "Access not configured.",
  "Trop d'essais. Réessayez plus tard.": "Too many attempts. Try again later.",
  "Identifiant ou mot de passe incorrect.": "Incorrect username or password.",
};

/** Les chemins relatifs d'une page, rendus absolus depuis `racine`.
 *
 *  Le 401.html français porte les chemins du gabarit — `css/…`, `images/…`,
 *  `about` — qui valent depuis la racine, d'où la page est servie d'ordinaire.
 *  Rendue à une autre URL, ils se résolvent à côté de celle-ci : `/property/css/…`
 *  ne répond rien. (Le miroir anglais a déjà ses assets en absolu, mais pas ses
 *  liens de navigation.) `new URL` fait le travail, `./` et `../` compris.
 */
function absolutise(html, racine) {
  return html.replace(
    /(\s(?:src|href)=")(?!\/|#|[a-z][a-z0-9+.-]*:)([^"]*)"/gi,
    (tout, avant, valeur) => {
      try {
        const cible = new URL(valeur, racine);
        return `${avant}${cible.pathname}${cible.search}${cible.hash}"`;
      } catch {
        return tout;
      }
    },
  );
}

/** La phrase d'accroche du gabarit, remplacée par celle de la porte du site. */
function remplaceIntro(html, texte) {
  return remplace(
    html,
    /(<p class="paragraph-large mg-top-small">)[\s\S]*?(<\/p>)/,
    (tout, avant, apres) => avant + texte + apres,
  );
}

/** Le champ de l'identifiant, posé avant celui du mot de passe : la page déployée (scripts/myproperties_page_acces.py)
 *  a son libellé « Password » devant le champ ; le gabarit, un libellé caché. En anglais, comme la page. Rempli après
 *  une erreur (`valeur`, échappé) : le mot de passe garde alors le focus, c'est lui qu'on ressaisit. */
function ajouteIdentifiant(html, requis, valeur = "") {
  const rempli = String(valeur || "").slice(0, 64);
  const champ = `<label for="identifiant">Username</label><input${rempli ? "" : " autofocus"} id="identifiant" name="identifiant" type="text" maxlength="64"` +
    `${rempli ? ` value="${echappe(rempli)}"` : ""} autocomplete="username" autocapitalize="none" spellcheck="false"${requis ? " required" : ""}/>`;
  const libelle = /<label[^>]*for="pass"[^>]*>/;
  if (!libelle.test(html)) return html;
  // Vide, l'identifiant prend le focus de la page : il se saisit en premier.
  const sansFocus = rempli ? html : html.replace(/<input[^>]*\bid="pass"[^>]*>/, (balise) => balise.replace(/\sautofocus(?:="[^"]*")?/, ""));
  return remplace(sansFocus, libelle, (tout) => champ + tout);
}

/** Le message d'erreur, dans l'encart du gabarit — rendu visible, et remonté.
 *
 *  Deux raisons pour lesquelles le gabarit ne l'afficherait pas tel quel.
 *  Le gabarit masque l'encart d'erreur en CSS et ne le montre qu'après un envoi
 *  refusé, côté navigateur ; le worker, lui, rend une page neuve, d'où le
 *  `display:block`. Et l'encart est posé sous la carte, à quelque sept cents
 *  pixels du champ : le visiteur qui se trompe de mot de passe verrait sa
 *  saisie s'effacer sans un mot d'explication. On le remonte sous l'accroche,
 *  là où il regarde.
 *
 *  Le texte du gabarit est remplacé, non complété : un seul refus, une seule
 *  phrase.
 */
function injecteErreur(html, message) {
  const motif =
    /<div class="error-message-wrapper[^"]*"[^>]*>\s*<div>[\s\S]*?<\/div>\s*<\/div>/;
  const encart = html.match(motif);
  if (!encart) return html;
  const accroche = /(<p class="paragraph-large mg-top-small">[\s\S]*?<\/p>)/;

  const remonte = remplace(
    remplace(encart[0], /(<div class="error-message-wrapper[^"]*")/, (t, ouverture) =>
      `${ouverture} style="display:block"`),
    /<div>[\s\S]*?<\/div>/,
    `<div>${echappe(message)}</div>`,
  );

  // La page sans accroche (celle du .ch) a déjà son encart sous le champ : il reste en place.
  if (!accroche.test(html)) return remplace(html, motif, remonte);
  return remplace(
    html.replace(motif, ""),
    accroche,
    (tout, phrase) => phrase + remonte,
  );
}

/** `String.replace` sans l'interprétation des `$` du texte de remplacement. */
function remplace(texte, motif, par) {
  return typeof par === "function"
    ? texte.replace(motif, par)
    : texte.replace(motif, () => par);
}

// ─── Utilitaires ─────────────────────────────────────────────────

function echappe(texte) {
  return texte.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function sha256(texte) {
  const octets = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
  return Array.from(new Uint8Array(octets))
    .map((o) => o.toString(16).padStart(2, "0"))
    .join("");
}

// Comparaison à durée constante : une comparaison qui s'arrête au premier
// caractère différent laisse deviner le mot de passe par mesure du temps.
function egaliteConstante(a, b) {
  if (a.length !== b.length) return false;
  let ecart = 0;
  for (let i = 0; i < a.length; i++) ecart |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return ecart === 0;
}
