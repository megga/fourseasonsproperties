// Le SiteRendu d'un site (ce que page.mjs, tete.mjs et servir.mjs lisent), composé depuis site.mjs.
//
// SITE et CLIENT viennent de site.mjs (scripts/site-config.mjs, depuis clients/<client>/client.json) : les champs
// écrits à la main. Le reste se calcule ailleurs et arrive en paramètre : le taux (D1, sinon celui-ci), les communes
// (le nom anglais de chaque commune), les empreintes « ?v= » des feuilles et des scripts, l'adresse versionnée de
// l'image d'aperçu et la table des fichiers renommés à la mise en ligne. Sans eux : aucun taux, aucune commune
// traduite, aucune empreinte, l'aperçu sans version, aucun renommage.
//
// La garde du rendu (tests/rendu-identique.test.mjs) compose le SiteRendu de chaque site par cette même fonction.
//
// Aucune dépendance : ce module tourne dans le worker comme dans les scripts Node.

/** Le SiteRendu du site. calcules : {taux, communes, empreintes, apercu, chemins}. */
export function composerSiteRendu(SITE, CLIENT, calcules = {}) {
  const { taux = null, communes = {}, empreintes = {}, apercu = "/images/charte/apercu.jpg", chemins = {} } = calcules;
  return {
    cle: SITE.cle,
    domaine: SITE.domaine,
    devise: SITE.devise,
    localites: SITE.localites,
    lieu: SITE.lieu,
    chiffres: SITE.chiffres,
    accroche: SITE.accroche,
    carte_quartier: SITE.carte_quartier,
    titre: SITE.titre,
    h1: SITE.h1,
    phrase: SITE.phrase,
    bienvenue: SITE.bienvenue || null,
    logo: SITE.logo,
    ville: SITE.ville,
    taux,
    quartiers: SITE.quartiers || {},
    nomClient: CLIENT.nom,
    communes,
    empreintes,
    apercu,
    chemins,
    mapbox: SITE.mapbox === true,
  };
}
