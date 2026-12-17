// Les modules de la gestion (design, section 5 bis ; tâche 11 bis du plan multi-client).
//
// Le socle est commun à tous les clients : connexion, session, comptes et rôles, journal, depot.mjs, D1 et R2, le
// déploiement. Tout le reste est un module, que client.json allume dans `modules`. Ce registre dit, pour chacun :
//   routes    les routes de l'API (sans le préfixe /api/gestion) : la gestion rend 404 pour celle d'un module éteint,
//             avant tout autre traitement (serveur.mjs, gestion()) ;
//   scripts   ses scripts de gestion/index.html : scripts/site-config.mjs n'écrit que ceux des modules allumés ;
//   menu      les vues (S.vue de l'application) et les fenêtres qu'il porte (« reglages », la fenêtre Réglages) ;
//   demande   les modules sans lesquels il ne s'allume pas ;
//   secrets, liaisons   ce que scripts/nouveau-client.mjs fait poser et lier (décision 13.2).
// Chaque route et chaque script appartient au socle ou à un seul module (tests/modules.test.mjs). Les expressions
// suivent les prédicats relevantDes* et les tests de actions.mjs : un chemin qu'un module servirait, quel qu'il soit,
// est à lui.
//
// Importé par serveur.mjs et scripts/site-config.mjs, jamais servi (le worker refuse /gestion/*.mjs).

const BIEN = "\\/annonces\\/[a-z0-9-]+";
const re = (source) => new RegExp(`^${source}$`);
const SOCLE_MEGGA = ["SOCLE_URL", "SOCLE_SITE_CLE", "SOCLE_CLIENT"];

export const SOCLE = {
  routes: [re("\\/donnees"), re("\\/annonces\\/importer"), re("\\/export")],
  scripts: ["/js/motion.js", "app/api.js", "app/socle.js", "app/vues.js", "app/versions.js", "app/fenetres.js", "app/menus.js",
    "app/actions.js", "app/reglages.js", "app/mobile.js", "app/brouillons.js", "app/historique.js", "app/evenements.js"],
  menu: ["versions"],
  secrets: ["GESTION_SECRET", "GESTION_COMPTES", "GESTION_GITHUB_TOKEN", "GESTION_DEPOT", "GESTION_BRANCHE", "ANNONCES_SOURCE", "ANNONCES_EXPORT_GIT"],
  liaisons: ["ANNONCES", "PHOTOS", "ASSETS"],
};

export const MODULES = {
  biens: {
    routes: [
      re("\\/annonces"),
      re("\\/annonces\\/(?!importer$)[a-z0-9-]+"),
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
      re("\\/personnes(?:\\/(?:[0-9a-f]{12}(?:\\/mot-de-passe|\\/biens\\/[a-z0-9-]{1,120})?|commun\\/[a-z]+|flous))?"),
    ],
    scripts: ["app/acces.js"],
    menu: ["acces", "reglages"],
    demande: ["biens"],
    secrets: ["MYPROPERTIES_ACCES", "CADENAS_API", "RENDU", "GESTION_ALIX_CLE", ...SOCLE_MEGGA],
    liaisons: ["PHOTOS", "COMPTEURS", "ALIX"],
  },
  contacts: {
    routes: [/^\/clients(?:$|\/(?!correspondances$))/, /^\/partenaires(?:$|\/)/],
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

/** gestion/index.html sans les scripts des modules éteints ; l'ordre et le reste du texte ne bougent pas. */
export function indexAvecModules(texte, noms) {
  const liste = new Set(noms || []);
  const eteints = new Set(Object.entries(MODULES).filter(([m]) => !liste.has(m)).flatMap(([, d]) => d.scripts));
  return texte.split("\n").filter((l) => {
    const m = /^<script src="([^"]+)"><\/script>$/.exec(l);
    return !(m && eteints.has(m[1]));
  }).join("\n");
}
