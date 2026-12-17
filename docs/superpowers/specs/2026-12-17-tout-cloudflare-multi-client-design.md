# Tout sur Cloudflare, et un deuxième client sans toucher au code

Design du 17.12.2026. Il remplace la voie B du design du 14.12.2026 (`2026-12-14-annonces-d1-temps-reel-design.md`) : Julien a demandé le 17.12 de passer à 100 % Cloudflare, et de préparer l'ouverture du CRM à d'autres clients, peut-être dès janvier 2027. Les sections 1 et 2 de l'ancien design (les tables D1, `depot.mjs`) sont reprises ici et complétées. Ses sections 3, 3 bis, 4, 4 bis et 5 tombent.

## Pourquoi

Un enregistrement de Grégory met 2 à 3 minutes à paraître, parce que la donnée vit dans Git et que chaque enregistrement relance GitHub Actions : 304 déploiements et 591 minutes facturées du 06.12 au 16.12.2026. La voie B ramenait 248 gestes sur 304 à une seconde, mais gardait 27 déploiements et un délai de 8 à 9 minutes pour un nouveau bien.

La lecture des scripts le 17.12 a changé le calcul. Trois scripts seulement fabriquent les pages servies. `myproperties_marbella_fiche.py` (330 lignes) est une fonction sans dépendance qui remplit un modèle. Dans `myproperties-site-marbella.py`, environ 200 lignes font la grille. L'en-tête d'une fiche ne contient que des champs de l'annonce. Faire fabriquer les pages par le worker coûte donc 7 à 10 jours, et non plusieurs semaines.

Le deuxième client pousse dans le même sens. Aujourd'hui la donnée de Four Seasons est dans le dépôt du code, le nom du client est écrit dans une quinzaine de lignes, et chaque site est réglé par un script Python qui réécrit `_worker.js`. Ouvrir un client demanderait de copier le dépôt. Une fois la donnée dans D1 et le client décrit dans un fichier, le même code sert tout le monde.

## Objectifs

- Tout geste de la gestion ou d'Alix est visible sur les sites en moins de 5 secondes, en français et en anglais : champs, photos, nouveau bien, document, vidéo, archivage, passage en privé.
- Aucun geste de la gestion ou d'Alix ne lance GitHub Actions. GitHub ne sert plus qu'au code.
- La donnée d'un client ne vit plus dans Git. Elle est dans sa base D1 et son espace R2, sauvegardée chaque nuit dans R2.
- Deux clients partagent l'accès au CRM et l'architecture, pas forcément les mêmes modules : chaque client allume les siens, et un module écrit pour un client ne pèse pas sur les autres.
- Ouvrir un client tient en un fichier `clients/<cle>/client.json`, une commande, et les secrets à poser. Aucune ligne de code modifiée. Cible : une demi-journée, nom de domaine compris.
- Les données de deux clients ne se croisent jamais : une base, un espace R2 et des projets Pages par client.
- Les pages servies par le worker sont identiques à celles d'aujourd'hui, à l'octet près, sur les 205 annonces, les trois sites et les deux langues, au moment de la bascule.

## Non-objectifs

- Alix pour un nouveau client. Alix vit dans `megga-agents` ; son ouverture à un client est un chantier de ce dépôt-là.
- Écrire les modules d'un futur client. Ce design pose la place où ils se rangent et la façon de les allumer ; leur contenu se décide avec le client.
- Découper les fichiers de la gestion d'aujourd'hui. Les modules existants sont déclarés dans un registre, leurs fichiers restent où ils sont.
- Une seule base pour tous les clients (multi-tenant). À deux ou cinq clients, une base par client isole mieux et coûte moins de code.
- Sortir les photos d'origine de Four Seasons du dépôt (`templates/myproperties/images`). Elles restent servies comme aujourd'hui.
- Déplacer la construction du code hors de GitHub Actions. Elle ne tourne plus que sur les changements de code.
- Renommer le dépôt.

## Ce qui serait un échec, même si ça marche

- Un bien supprimé, masqué ou passé en privé qui reste visible : par une ancienne page restée dans le déploiement, ou par un cache.
- Une page servie par le worker qui diffère de la page d'aujourd'hui : typographie, apostrophes, chiffres, balises pour les moteurs, attributs de tri et de recherche.
- Un site plus lent. Cible : moins de 30 ms de plus par page quand rien n'a changé, une seule lecture D1 légère.
- Un site public en panne parce que D1 ne répond pas.
- La perte d'un enregistrement, ou un écrasement silencieux quand deux personnes modifient la même annonce.
- Un nouveau client qui voit une donnée, une photo ou un réglage de Four Seasons.
- Un module éteint qui reste joignable : son écran caché, mais sa route ouverte.
- Grégory qui perd un écran ou un réglage parce que les modules ont été rangés.

## Contraintes

- Une ligne D1 ne dépasse pas 2 Mo, et le fichier des annonces pèse 2,8 Mo : une ligne par annonce (la plus grosse 23,7 ko, 205 annonces).
- Toutes les écritures passent par `lire` et `modifierDepot` (`gestion/depot.mjs`, 42 appels). Leur signature reste : gestion, Alix et traduction ne changent pas.
- Les portes du worker (verrou, accès nominatifs, cadenas, mandats hors marché, 1 341 lignes) ne changent pas. Elles appellent toutes `page()` puis `fichier()` : le rendu se branche là, et nulle part ailleurs.
- `sansBiensCaches`, `marquerBiens` et `marquerVerrou` retravaillent la page servie. Ils doivent recevoir du worker le même HTML que celui des fichiers d'aujourd'hui.
- Un projet Pages n'a pas de tâche planifiée. La sauvegarde de nuit et le taux de change demandent un petit Worker par client.
- Le taux BCE est lu aujourd'hui à chaque construction. Sans construction quotidienne il vieillirait : il doit être relu chaque jour.
- Le dépôt n'a qu'une dépendance (`playwright`). Les tests sont des scripts Node (`cas(nom, ok)`), avec les doublures de `tests/gestion-faux.mjs` (`fauxD1`, `fauxR2`, `fauxGithub`).
- Les textes visibles restent ceux de Julien et de Grégory. Aucun texte d'aide n'est ajouté à un écran.

## La conception

### 1. Les tables D1

Une base par client, liée sous le nom `ANNONCES` à tous ses projets Pages. Pour Four Seasons : `fsp-annonces`.

- `annonces(slug TEXT PRIMARY KEY, donnee TEXT NOT NULL, resume TEXT NOT NULL, site TEXT NOT NULL, rang INTEGER NOT NULL, version INTEGER NOT NULL, modifie INTEGER NOT NULL)`. `donnee` est l'objet JSON de l'annonce tel qu'il est dans le fichier. `site` est la clé du site qui la montre (section 5). Un index porte sur `site`.
- `resume` est ce qu'il faut pour la grille, le manifeste des accès et le plan du site, sans les textes longs : l'annonce sans `description`, sans `en.description` ni `en.photos`, avec `photos` réduit à sa première entrée, plus `fichiers: {photos: [noms], videos: [noms], documents: [noms]}`. La grille ne lit jamais `donnee`.
- `masquees`, sur le même modèle.
- `documents(chemin TEXT PRIMARY KEY, texte TEXT NOT NULL, version INTEGER NOT NULL)` : le reste du fichier des annonces sous `objets:reste` (avec l'ordre de ses clés, pour le rendre à l'octet près), `photos-r2.txt`, `pages.json`, `articles.json`, `chassis.json`, et le taux de change sous `taux`.
- `journal(id INTEGER PRIMARY KEY, quand INTEGER, auteur TEXT, message TEXT, slug TEXT, avant TEXT, apres TEXT)`.
- `etat(cle TEXT PRIMARY KEY, valeur TEXT)`. La clé `version` est un compteur qui avance d'un cran à chaque écriture réussie. Tout cache se range sous ce numéro.

### 2. `depot.mjs` lit et écrit D1

Les signatures de `lire` et de `modifierDepot` restent. `config.source` vaut `d1` ou `git` (variable `ANNONCES_SOURCE`, `git` par défaut).

- `lire` reconstruit le texte de `config/myproperties-objets.json` depuis D1, identique à l'octet près à ce que `versJson` écrit. Le `sha` de la donnée devient `d<version>`.
- `modifierDepot` compare l'ancien et le nouvel objet et n'écrit que les annonces changées, dans un seul `db.batch()`. Chaque ligne s'écrit sous `WHERE version = ?`. Si une condition ne tient pas, rien n'est écrit et `modifier` est rejoué, trois fois au plus, puis 409. Deux personnes sur deux annonces différentes passent toutes les deux. `resume`, `site`, le journal et `etat.version` s'écrivent dans le même lot.
- Pendant la transition, `ANNONCES_EXPORT_GIT=1` fait suivre chaque écriture D1 d'un commit de l'état complet par le chemin d'aujourd'hui (`ecrire`). Les sites statiques continuent donc de se reconstruire, et revenir à `git` ne perd rien. La variable s'éteint à la bascule du rendu (section 7).

### 3. Le rendu par le worker

Un dossier `templates/myproperties/rendu/`, importé par le worker et jamais servi. Des fonctions pures : une annonce et un site en entrée, du texte HTML en sortie.

- `fiche.mjs` reprend `myproperties_marbella_fiche.py` : `corps()`, `detail()`, `nombre()`, `separe()`, `etage()`, la carte du quartier.
- `tri.mjs` reprend `myproperties_tri.py` : attributs de tri, texte de recherche, barre.
- `carte.mjs` reprend la carte de la grille, le choix des chiffres (`valeur()`), le lieu, le tri par prix.
- `tete.mjs` rend les balises de l'en-tête d'une fiche : titre (« titre, commune - nom du client »), description (l'accroche), adresses canonique et par langue, image de partage.
- `page.mjs` pose le corps et l'en-tête dans un habillage, et rend la fiche, l'accueil, le plan du site, le manifeste des accès et les cartes des biens masqués.
- `source.mjs` lit D1 et tient le cache. `servir.mjs` répond à une requête.

Les habillages sont le reste de la page : `<head>` fixe, mesure d'audience, feuilles, scripts et leur empreinte. Ils sont rangés dans `rendu/habillage/` (`fiche.fr.html`, `fiche.en.html`, `accueil.fr.html`, `accueil.en.html`), avec des marques `{{…}}` que le site et l'annonce remplissent. Un script les tire des pages fabriquées aujourd'hui, et échoue si les trois sites ne se ramènent pas au même habillage.

Ce que le worker sert depuis D1 : `/`, `/en/`, `/property/<slug>`, `/en/property/<slug>`, `/sitemap.xml`. Le manifeste des accès (`lireManifeste`) et les cartes masquées du cadenas viennent aussi de D1. Tout le reste (feuilles, scripts, pages 401 et 404, la gestion) reste un fichier du déploiement.

Une fiche existe si son bien est dans la liste du site, avec la règle de `biens_du_site()`. Sinon le worker rend la page 404 : il ne retombe jamais sur un fichier du déploiement. À la bascule, le déploiement ne contient plus ni `index.html` ni `property/`.

Le cache. À chaque requête de page, le worker lit `etat.version` (gardée 2 secondes dans la mémoire de l'isolat). Il cherche la page dans le cache de Cloudflare sous la clé site, chemin et version. S'il ne la trouve pas, il la fabrique : une ligne `donnee` pour une fiche, les `resume` du site pour la grille. Chaque page fabriquée est aussi gardée 24 heures sous une clé sans version : si D1 ne répond pas, le worker sert cette dernière copie plutôt qu'une erreur.

La variable `RENDU` vaut `statique` (aujourd'hui) ou `d1`.

### 4. La garde du rendu identique

`scripts/oracle-sites.sh` rejoue la préparation des trois déploiements (les mêmes commandes que les trois workflows) dans un dossier temporaire, hors ligne. `tests/rendu-identique.test.mjs` compare ensuite chaque accueil et chaque fiche, dans les deux langues, à la page rendue par `rendu/` sur la même donnée et le même taux, à l'octet près. Il entre dans la CI (`npm run test:parite`) et arrête la fusion au premier écart.

La chaîne Python reste la référence tant que Four Seasons n'a pas basculé. Elle sort du déploiement ensuite, et le test compare alors à des pages de référence gardées dans le dépôt.

### 5. Le client dans un fichier

`clients/<cle>/client.json` décrit un client. Pour Four Seasons, il reprend ce qui est aujourd'hui dispersé : `DESTINATIONS` (Python), `DOMAINE` et `ANCIENS_DOMAINES` (`_worker.js`), `DOMAINES` et `LIEN_SITE` (`gestion/app`), l'adresse d'expédition, le contexte des consignes de traduction, les mots de passe refusés, le nom du service d'Alix.

- Le client : `cle`, `nom`, `modules`, `courriel_gestion`, `traduction.contexte`, `mots_faibles`, `alix.service`, `mesure_audience`.
- Chaque site : `cle`, `projet` (Pages), `domaine`, `anciens_domaines`, `public`, `gestion`, `porte`, `devise`, `localites` (les `localite_slug` qu'il montre, ou `null` pour « tout le reste »), `lieu` (`commune` ou `quartier`), `chiffres`, `accroche`, `carte_quartier`, `phrase`, `titre`, `h1`, `bienvenue`, `apercu`, `logo`.

Au déploiement, `scripts/site-config.mjs <client> <site> <dossier>` écrit `site.mjs` (`export const CLIENT`, `export const SITE`) dans le dossier du projet, et `gestion/client.json` pour l'application. Le worker, la gestion et le rendu l'importent. Le dépôt garde un `site.mjs` par défaut, celui de Four Seasons Genève, pour que les tests tournent. Ce fichier remplace `ouvre_le_worker()`, qui réécrivait les constantes de `_worker.js`.

Un client peut n'avoir aucun site (`sites: []` et un seul projet pour la gestion) : il reçoit le CRM seul.

### 5 bis. Les modules

Julien l'a précisé le 17.12.2026 : un autre client aura peut-être des modules différents de ceux de Grégory. Ce que les clients partagent, c'est l'accès au CRM et l'architecture.

Le socle est commun à tous : connexion, session, comptes et rôles, réglages, journal, `depot.mjs`, D1 et R2, le déploiement. Tout le reste est un module, que `client.json` allume dans `modules`.

Les modules d'aujourd'hui, tels que le menu de la gestion les montre :

| Module | Ce qu'il porte |
|---|---|
| `biens` | Portefeuille, fiche d'un bien, photos, documents, vidéos, traduction |
| `sites` | Les sites publics (section 3), l'écran Accès, le cadenas, les accès nominatifs |
| `contacts` | Clients, carnets, partenaires |
| `match` | Les correspondances entre recherches et biens |
| `notes` | Notes et rappels |
| `dictee` | La dictée |
| `fiche-pdf` | La fiche PDF d'un bien |
| `alix` | Activité et paramètres d'Alix |

`gestion/modules.mjs` tient le registre : pour chaque module, ses routes d'API, ses scripts d'application, ses entrées de menu, les modules dont il dépend (`sites`, `match` et `fiche-pdf` demandent `biens`). Le serveur rend 404 pour la route d'un module éteint, avant tout autre traitement. Le déploiement n'envoie que les scripts des modules allumés, et le menu ne montre que leurs entrées. Four Seasons les allume tous : rien ne change pour Grégory.

Un module nouveau vit dans `gestion/modules/<nom>/` : un fichier serveur qui exporte ses routes, un fichier d'application qui exporte son écran, et sa ligne dans le registre. S'il a ses tables, elles vont dans la base du client et se créent à l'allumage. Il n'importe que le socle et les modules dont il dépend.

### 6. Les ressources d'un client

`scripts/nouveau-client.mjs <cle>` lit `client.json` et crée, par `wrangler` : les bases D1 (`<cle>-annonces`, `<cle>-recherches`), l'espace R2 (`<cle>-photos`), un projet Pages par site, et le Worker des tâches. Il applique le schéma, lie les ressources aux projets, et liste les secrets à poser à la main (`GESTION_SECRET`, `GESTION_COMPTES`, clé Gemini). Il peut se relancer sans rien casser, et `--a-blanc` n'affiche que les commandes.

Le Worker des tâches (`workers/taches/`, un par client, lié à `ANNONCES` et à `PHOTOS`) fait deux choses. Chaque nuit à 3 h, heure de Genève, il écrit tous les textes de D1 dans R2 sous `sauvegardes/annonces/AAAA-MM-JJ.json` et efface les sauvegardes de plus de 90 jours. Chaque jour après la publication de la BCE, il relit le taux et le range dans `documents` sous `taux`.

Un seul workflow, `deploy-client.yml`, déploie tous les projets de tous les clients, à partir des fichiers `clients/*/client.json`. Il ne part plus sur `config/**`.

### 7. La bascule de Four Seasons

1. Créer `fsp-annonces`, la lier aux trois projets. Déployer avec `ANNONCES_SOURCE=git`.
2. Importer : `POST /api/gestion/annonces/importer` (administrateur) charge Git dans D1, relit par `lire`, et vérifie l'identité octet pour octet.
3. Passer à `ANNONCES_SOURCE=d1` avec `ANNONCES_EXPORT_GIT=1`, hors des heures de Grégory. Les sites se reconstruisent encore comme aujourd'hui. Retour en arrière : repasser à `git`.
4. Déployer le rendu avec `RENDU=statique`. Comparer en production, sur chaque site, chaque page à son rendu D1. Le moyen reste à décider avec Julien en phase 4, parce que le cookie de la gestion n'atteint pas les domaines des sites.
5. Passer à `RENDU=d1` site par site : Dubaï, Marbella, puis Genève.
6. Éteindre `ANNONCES_EXPORT_GIT`. Retirer `config/**` du déclencheur, et `index.html`, `property/` et `cadenas/` du déploiement. Déployer le Worker des tâches.
7. Ajouter la ligne de version à la page Versions de la gestion.

Retour en arrière après l'étape 6 : `POST /api/gestion/export` écrit l'état de D1 dans Git, puis `RENDU=statique` et `ANNONCES_SOURCE=git`.

## Estimation

| Partie | Jours |
|---|---|
| D1 source, import, export de transition | 2 à 3 |
| Rendu par le worker, habillages, garde du rendu | 6 à 7 |
| Client dans un fichier, modules, ressources, workflow unique | 5 |
| Tâches de nuit, bascule de Four Seasons | 1 à 2 |

Soit 14 à 17 jours. Commencé le 18.12.2026, le chantier finit dans la seconde moitié de janvier 2027, fêtes comprises. Un client qui ne prend pas de site peut ouvrir après la donnée dans D1 et le client dans un fichier, soit 7 à 8 jours.

## Décidé par Julien

- 100 % Cloudflare pour la donnée et la publication (17.12.2026).
- Préparer l'ouverture à d'autres clients, peut-être en janvier 2027 (17.12.2026).
- Les clients partagent l'accès au CRM et l'architecture ; leurs modules peuvent différer (17.12.2026).
- Une base par client, jamais une base commune : « c'est très important » (17.12.2026).
- Les huit modules de la section 5 bis et le socle commun (17.12.2026).
- La sauvegarde de nuit dans R2, gardée 90 jours, à la place de l'historique Git (17.12.2026).
- Ses PR sur `config/myproperties-objets.json` s'arrêtent : le fichier quitte Git. À la place, `scripts/annonces.mjs tirer` écrit le fichier depuis D1 et `pousser` le renvoie, en refusant toute annonce modifiée entre-temps. Avant d'écrire, `pousser` affiche les annonces et les champs changés et demande une confirmation, à la place de la relecture du diff dans GitHub. Cela remplace sa décision du 14.12.2026 (17.12.2026).


## Mes choix, à corriger si besoin

- La transition garde Git à jour (`ANNONCES_EXPORT_GIT`) jusqu'à ce que le rendu soit prouvé.
- La bascule du rendu se fait site par site, Genève en dernier.
- Les habillages sont des fichiers du dépôt, tirés des pages d'aujourd'hui par un script.
- Si D1 ne répond pas, le site sert la dernière page fabriquée, jusqu'à 24 heures.
- Les photos d'origine de Four Seasons restent dans le dépôt.

## Laissé au constructeur

- Le nom exact des marques des habillages.
- La forme HTML exacte que BeautifulSoup écrit (`/>`, attributs sans valeur) : le rendu JavaScript écrit la même, la garde tranche.
- La façon de lier les ressources aux projets Pages (commande `wrangler` ou API).
