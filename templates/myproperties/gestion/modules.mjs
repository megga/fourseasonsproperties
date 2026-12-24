// Les modules de la gestion (design, section 5 bis ; tâche 11 bis du plan multi-client).
//
// Le socle est commun à tous les clients : connexion, session, comptes et rôles, journal, depot.mjs, D1 et R2, le
// déploiement. Tout le reste est un module, que client.json allume dans `modules`. Ce registre dit, pour chacun :
//   routes    les routes de l'API (sans le préfixe /api/gestion) : la gestion rend 404 pour celle d'un module éteint,
//             avant tout autre traitement (serveur.mjs, gestion()) ;
//   scripts   ses scripts de gestion/index.html : scripts/site-config.mjs n'écrit que ceux des modules allumés ;
//   styles    ses feuilles de style de gestion/index.html (<link rel="stylesheet">), retirées comme ses scripts ;
//   menu      les vues (S.vue de l'application) et les fenêtres qu'il porte (« reglages », la fenêtre Réglages) ;
//   demande   les modules sans lesquels il ne s'allume pas ;
//   secrets, liaisons   ce que scripts/nouveau-client.mjs fait poser et lier (décision 13.2), sur le projet qui porte
//             la gestion ; un projet sans gestion n'en reçoit que la part que lit le worker public (PUBLIC, plus bas).
// Chaque route et chaque script appartient au socle ou à un seul module (tests/modules.test.mjs). Les expressions
// suivent les prédicats relevantDes* et les tests de actions.mjs : un chemin qu'un module servirait, quel qu'il soit,
// est à lui.
//
// Importé par serveur.mjs et scripts/site-config.mjs, jamais servi (le worker refuse /gestion/*.mjs).

const BIEN = "\\/annonces\\/[a-z0-9-]+";
const re = (source) => new RegExp(`^${source}$`);
const SOCLE_MEGGA = ["SOCLE_URL", "SOCLE_SITE_CLE", "SOCLE_CLIENT"];

export const SOCLE = {
  // Le fichier des annonces (scripts/annonces.mjs, tâche 15) : au socle, comme l'import.
  routes: [re("\\/donnees"), re("\\/annonces\\/importer"), re("\\/annonces\\/fichier"), re("\\/export")],
  scripts: ["/js/motion.js", "app/icones.js", "app/api.js", "app/socle.js", "app/vues.js", "app/versions.js", "app/fenetres.js", "app/menus.js",
    "app/actions.js", "app/reglages.js", "app/mobile.js", "app/brouillons.js", "app/historique.js", "app/evenements.js"],
  menu: ["versions"],
  secrets: ["GESTION_SECRET", "GESTION_COMPTES", "GESTION_COMPTES_EQUIPE", "GESTION_GITHUB_TOKEN", "GESTION_DEPOT", "GESTION_BRANCHE", "ANNONCES_SOURCE", "ANNONCES_EXPORT_GIT",
    "GESTION_JETON"],
  liaisons: ["ANNONCES", "PHOTOS", "ASSETS"],
};

export const MODULES = {
  biens: {
    routes: [
      re("\\/annonces"),
      re("\\/annonces\\/(?!importer$|fichier$)[a-z0-9-]+"),
      re(`${BIEN}\\/(?:photos|documents|videos|videos\\/envoi|videos\\/envoi\\/fin|visibilite|legendes|traduire|garder|prive)`),
      re(`${BIEN}\\/(?:pieces(?:\\/[^/]+?(?:\\/publier)?)?|documents\\/\\d{1,3}\\/interne)`),
    ],
    scripts: [],
    menu: ["portefeuille", "fiche"],
    demande: [],
    secrets: ["GEMINI_API_KEY", "GEMINI_MODELE"],
    liaisons: ["PHOTOS"],
  },
  sites: {
    routes: [
      /^\/cadenas\//,
      re("\\/acces(?:\\/site|\\/cadenas)?"),
      re("\\/acces\\/(?:porte|verrou)\\/[a-z]+"),
      re(`${BIEN}\\/(?:acces|cle)`),
      re("\\/personnes(?:\\/(?:[0-9a-f]{12}(?:\\/mot-de-passe|\\/fermer-sessions|\\/biens\\/[a-z0-9-]{1,120})?|commun\\/[a-z]+|flous))?"),
    ],
    scripts: ["app/acces.js"],
    styles: ["app/acces.css"],
    menu: ["acces", "reglages"],
    demande: ["biens"],
    secrets: ["MYPROPERTIES_ACCES", "ACCES_SECRET", "CADENAS_API", "RENDU", "GESTION_ALIX_CLE", ...SOCLE_MEGGA],
    liaisons: ["PHOTOS", "COMPTEURS"],
  },
  contacts: {
    routes: [/^\/clients(?:$|\/(?!correspondances(?:$|\/envoi(?:\/etat)?$)|envois$))/, /^\/partenaires(?:$|\/)/],
    scripts: [],
    menu: ["recherches", "partenaires"],
    demande: [],
    secrets: [],
    liaisons: ["RECHERCHES", "PHOTOS"],
  },
  match: {
    routes: [re("\\/clients\\/correspondances")],
    scripts: ["app/match.js"],
    menu: ["match"],
    // Valider écrit un envoi dans la recherche du client (T5).
    demande: ["biens", "contacts"],
    secrets: [],
    liaisons: ["RECHERCHES"],
  },
  // Les envois (lot 5, Greg, 21.12.2026) : la vue des biens envoyés aux clients, la saisie à la main et la relance
  // quatre jours après un envoi sans retour, jusqu'à WhatsApp par les rappels des notes (gestion/envois.mjs). Allumé,
  // il ne s'ouvre qu'aux comptes de sa liste (gestion/envois-comptes.mjs) ; éteint ou fermé, pas de vue, pas de route, et
  // un envoi ne pose aucun rappel.
  envois: {
    routes: [re("\\/clients\\/envois")],
    scripts: ["app/envois.js"],
    styles: ["app/envois.css"],
    menu: ["envois"],
    demande: ["contacts", "notes"],
    secrets: [...SOCLE_MEGGA],
    liaisons: ["RECHERCHES"],
  },
  // L'envoi d'un bien au client par WhatsApp depuis Match (24.12.2026) : l'aperçu, l'envoi et les états poussés par Alix
  // (gestion/envoi-match.mjs). Allumé, il ne s'ouvre qu'aux comptes de sa liste (gestion/envoi-match-comptes.mjs), à part de
  // celle des envois. alix-panneau : la clé qui signe le compte envoyé au socle (GESTION_PANNEAU_CLE) est la sienne.
  "envoi-match": {
    routes: [re("\\/clients\\/correspondances\\/envoi(?:\\/etat)?")],
    scripts: ["app/envoi-match.js"],
    styles: ["app/envoi-match.css"],
    menu: [],
    demande: ["match", "alix-panneau"],
    secrets: [...SOCLE_MEGGA],
    liaisons: ["RECHERCHES", "PHOTOS"],
  },
  notes: {
    routes: [/^\/notes(?:$|\/)/],
    scripts: ["app/notes.js", "app/notes-fiches.js"],
    menu: ["notes"],
    demande: [],
    secrets: [...SOCLE_MEGGA],
    liaisons: ["RECHERCHES"],
  },
  dictee: {
    routes: [re("\\/dictee(?:\\/propre)?")],
    // app/dictee-capteur.js aussi, chargé par app/dictee.js, hors de index.html.
    scripts: ["app/dictee.js"],
    menu: [],
    // Le moteur de la dictée sert l'écran Notes (décision 11b.6).
    demande: ["notes"],
    secrets: [...SOCLE_MEGGA],
    liaisons: ["RECHERCHES"],
  },
  "fiche-pdf": {
    routes: [re("\\/fiches"), re(`${BIEN}\\/(?:fiche|fiche\\/apercu|fiche\\/traduire|fiche\\/remettre|pdf)`)],
    scripts: ["app/fiches.js"],
    menu: ["fiches"],
    demande: ["biens"],
    secrets: [...SOCLE_MEGGA, "GEMINI_API_KEY", "GEMINI_MODELE"],
    liaisons: [],
  },
  alix: {
    // /resume et la vitrine : seule Alix les appelle (T7).
    routes: [re("\\/alix\\/(?:journal|reglages)"), re("\\/resume"), re("\\/vitrine(?:\\/correspondances)?")],
    scripts: ["app/parametres.js"],
    menu: ["alix", "parametres"],
    demande: [],
    secrets: ["GESTION_ALIX_CLE", "GESTION_ALIX_COMPTES", ...SOCLE_MEGGA],
    liaisons: ["ALIX", "PHOTOS"],
  },
  // Alix en panneau (plan du 18.12.2026) : allumé, il ne s'ouvre qu'aux comptes de la liste rangée dans R2
  // (gestion/alix-panneau.mjs) ; pour les autres, la gestion répond comme s'il était éteint. GESTION_PANNEAU_CLE signe
  // le compte envoyé au socle (gestion/alix.mjs) : jamais sur un site public (PUBLIC), elle ne vaut pas SOCLE_SITE_CLE.
  "alix-panneau": {
    routes: [re("\\/alix\\/(?:conversation(?:\\/(?:tour|arreter))?|actions(?:\\/[^/]+(?:\\/annuler)?)?|a-traiter(?:\\/[^/]+)?|pieces(?:\\/[^/]+)?|traces)")],
    // app/alix.css aussi, chargé par app/alix.js, hors de index.html.
    scripts: ["app/alix.js"],
    menu: [],
    demande: [],
    secrets: [...SOCLE_MEGGA, "GESTION_PANNEAU_CLE"],
    liaisons: ["PHOTOS"],
  },
  // L'Apparence (maquette validée par Julien le 18.12.2026) : le mode sombre, les cinq couleurs, Réglages ouvert à tous
  // les comptes, les Paramètres d'Alix repensés, l'annonce des nouveautés. Coupé chez Four Seasons (client.json) tant
  // que le chantier n'est pas fini : sans lui, index.html n'a ni ses scripts ni sa feuille, et la gestion reste telle
  // que Greg la connaît. Pas de route : le choix se garde sur l'appareil.
  apparence: {
    routes: [],
    scripts: ["app/apparence-tete.js", "app/apparence.js"],
    styles: ["app/apparence.css"],
    menu: [],
    demande: [],
    secrets: [],
    liaisons: [],
  },
};

/**
 * Ce que lit le worker d'un site sans gestion : _worker.js et ce qu'il importe, hors de gestion/serveur.mjs, qu'il
 * n'appelle que sur le site qui a la gestion (GESTION_ACTIVE). scripts/nouveau-client.mjs ne pose sur un tel projet
 * que ces liaisons et ne demande que ces secrets, parmi ceux du socle et des modules allumés (relecture finale, B) :
 *   ANNONCES            le rendu depuis D1 (rendu/servir.mjs, _worker.js)
 *   PHOTOS              photos, vidéos et documents, les mots de passe rangés (acces.mjs, personnes.mjs)
 *   COMPTEURS           les essais de mot de passe (compteurs.mjs, par personnes.mjs et essais.mjs)
 *   ALIX                une demande d'information (/api/demande, demandes.mjs), sans le socle
 *   ASSETS              les fichiers du déploiement, fournis par Pages
 *   RENDU               le rendu depuis D1 (_worker.js) ; ANNONCES_SOURCE n'est lu que par gestion/serveur.mjs
 *   MYPROPERTIES_ACCES  le mot de passe du site à défaut de celui rangé (_worker.js)
 *   ACCES_SECRET        les accès nominatifs (personnes.mjs)
 *   GESTION_ALIX_CLE    une demande vers Alix, les liens signés des vidéos et des photos, le relais du cadenas
 *   CADENAS_API         l'API du cadenas des annonces (cadenas.mjs)
 *   SOCLE_*             les avis d'accès et les demandes, au socle (socle.mjs, par personnes.mjs et demandes.mjs)
 *   MAPBOX_TOKEN        le fond de la carte des fiches (rendu/servir.mjs), pour un site qui a mapbox
 * Jamais RECHERCHES, GESTION_SECRET, GESTION_COMPTES ni GESTION_ALIX_COMPTES : acces.mjs lit GESTION_SECRET, et sans
 * lui retombe sur MYPROPERTIES_ACCES, comme Marbella et Dubaï le font aujourd'hui.
 */
export const PUBLIC = {
  liaisons: ["ANNONCES", "PHOTOS", "COMPTEURS", "ALIX", "ASSETS"],
  secrets: ["RENDU", "MYPROPERTIES_ACCES", "ACCES_SECRET", "GESTION_ALIX_CLE", "CADENAS_API", ...SOCLE_MEGGA, "MAPBOX_TOKEN"],
};

/** Le module d'une route de l'API (sans /api/gestion), null pour le socle et pour une route inconnue. */
export function moduleDe(route) {
  if (SOCLE.routes.some((x) => x.test(route))) return null;
  return Object.keys(MODULES).find((m) => MODULES[m].routes.some((x) => x.test(route))) ?? null;
}

/** Les modules allumés d'un client (client.json, CLIENT de site.mjs) : ceux du registre seulement. */
export function allumes(client) {
  return new Set((Array.isArray(client?.modules) ? client.modules : []).filter((m) => m in MODULES));
}

/** Les erreurs d'une liste de modules : module inconnu, dépendance éteinte, biens absent. [] si elle est bonne. */
export function validerModules(noms) {
  if (!Array.isArray(noms)) return ["modules : une liste de noms"];
  const liste = new Set(noms);
  const erreurs = [];
  for (const n of liste) {
    if (!(n in MODULES)) {
      erreurs.push(`module inconnu : ${n}`);
      continue;
    }
    for (const d of MODULES[n].demande) if (!liste.has(d)) erreurs.push(`${n} demande ${d}`);
  }
  // L'application s'ouvre sur le Portefeuille : biens est allumé chez tous les clients (T6).
  if (!liste.has("biens")) erreurs.push("biens est demandé par tous les clients");
  return erreurs;
}

/** gestion/index.html sans les scripts ni les feuilles des modules éteints ; l'ordre et le reste du texte ne bougent pas. */
export function indexAvecModules(texte, noms) {
  const liste = new Set(noms || []);
  const eteints = new Set(Object.entries(MODULES).filter(([m]) => !liste.has(m)).flatMap(([, d]) => [...d.scripts, ...(d.styles || [])]));
  return texte.split("\n").filter((l) => {
    const m = /^<script src="([^"]+)"><\/script>$/.exec(l) || /^<link rel="stylesheet" href="([^"]+)">$/.exec(l);
    return !(m && eteints.has(m[1]));
  }).join("\n");
}
