// Écrit par scripts/site-config.mjs depuis clients/fourseasons/client.json, site geneve : ne pas éditer à la main.
export const CLIENT = {
  "cle": "fourseasons",
  "nom": "Four Seasons Properties",
  "depot": "megga/fourseasonsproperties",
  "courriel_gestion": "gestion@fourseasonsproperties.ch",
  "gestion": {
    "hote": "gestion.fourseasonsproperties.ch"
  },
  "traduction": {
    "contexte": "(Genève, Dubaï, Marbella) pour le site de Four Seasons Properties"
  },
  "resume_facette_en": "Four Seasons Properties lists {quoi}. Exceptional sales and rentals in Geneva and the Lake Geneva region, by Grégory Lyonnet.",
  "mots_faibles": [
    "fourseasons1",
    "fourseasons12",
    "fourseasons123",
    "fourseasonsproperties",
    "fourseasonsgroup",
    "geneve123456",
    "marbella1234",
    "dubai1234567"
  ],
  "alix": {
    "service": "fourseasons-alix",
    "socle_client": "four-seasons-properties"
  },
  "mesure_audience": "G-ZJBTJJ21VY",
  "modules": [
    "biens",
    "sites",
    "contacts",
    "match",
    "notes",
    "envois",
    "envoi-match",
    "dictee",
    "fiche-pdf",
    "alix",
    "alix-panneau",
    "apparence"
  ],
  "statique_herite": true,
  "sites": [
    {
      "cle": "marbella",
      "domaine": "fspmarbella.com",
      "localites": [
        "marbella"
      ]
    },
    {
      "cle": "dubai",
      "domaine": "fspdubai.com",
      "localites": [
        "dubai"
      ]
    },
    {
      "cle": "geneve",
      "domaine": "fspgeneva.com",
      "domaine_affiche": "fourseasonsproperties.ch",
      "localites": null
    }
  ]
};
export const SITE = {
  "cle": "geneve",
  "nom": "Suisse",
  "projet": "myproperties-preview",
  "domaine": "fspgeneva.com",
  "domaine_affiche": "fourseasonsproperties.ch",
  "ancien_domaine": "fourseasonsproperties.ch",
  "pages_dev": "myproperties-preview.pages.dev",
  "anciens_domaines": [
    {
      "domaine": "myproperties.ch",
      "renvoi": 301
    },
    {
      "domaine": "www.myproperties.ch",
      "renvoi": 301
    },
    {
      "domaine": "fourseasonsproperties.ch",
      "renvoi": 302
    },
    {
      "domaine": "www.fourseasonsproperties.ch",
      "renvoi": 302
    },
    {
      "domaine": "fourseasonsproperty.ch",
      "renvoi": 302
    },
    {
      "domaine": "www.fourseasonsproperty.ch",
      "renvoi": 302
    },
    {
      "domaine": "fourseasonsgroup.ch",
      "renvoi": 302
    },
    {
      "domaine": "www.fourseasonsgroup.ch",
      "renvoi": 302
    },
    {
      "domaine": "www.fspgeneva.com",
      "renvoi": 301
    }
  ],
  "public": false,
  "gestion": true,
  "porte": false,
  "mapbox": false,
  "devise": "CHF",
  "localites": null,
  "lieu": "commune",
  "chiffres": [
    "ch",
    "sdb",
    "hab",
    "ter"
  ],
  "accroche": true,
  "carte_quartier": false,
  "phrase": "Where Swiss Elegance Meets Luxury Real Estate",
  "titre": {
    "fr": "Accueil - Four Seasons Properties",
    "en": "Home - Four Seasons Properties"
  },
  "h1": {
    "fr": "Nos biens",
    "en": "Our properties"
  },
  "bienvenue": null,
  "fond_porte": {
    "video": "geneve-bienvenue-1080.mp4",
    "video_mobile": "geneve-bienvenue-720.mp4"
  },
  "apercu_source": "apercu-geneve.jpg",
  "logo": "/images/charte/logo-dark-mode-geneve.svg",
  "ville": "geneve",
  "quartiers": {}
};
