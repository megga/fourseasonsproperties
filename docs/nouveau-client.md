# Ouvrir un nouveau client

Un client tient dans un dossier, `clients/<cle>/`, et s'ouvre par une commande. Le client d'exemple, `clients/exemple/`, sert de modèle : un site public à Nyon, en francs suisses, avec les modules `biens`, `sites` et `contacts`.

## 1. Le dossier du client

Copier `clients/exemple/` sous la clé du client (minuscules, chiffres et tirets, sans tiret en tête, 40 caractères au plus), puis remplir `client.json`. Sa `cle` est le nom du dossier. `clients/exemple/client.json` porte la liste complète des champs ; les principaux :

- `cle`, `nom`, `depot`, `courriel_gestion`, `gestion.hote` (l'adresse de la gestion, un nom d'hôte), `traduction.contexte`, `resume_facette_en` (avec `{quoi}`), `mots_faibles`, `alix.service` (la règle de la clé) ;
- `alix.socle_client`, facultatif : le nom du client sur le socle MEGGA (la règle de la clé). Sans lui, le réglage `SOCLE_CLIENT` est demandé ; sans l'un ni l'autre, rien ne part vers le socle ;
- `mesure_audience`, facultatif : l'identifiant `G-…` de la mesure d'audience ;
- `ressources`, facultatif : le préfixe des ressources (la clé par défaut), ou un objet `{"prefixe": …, "annonces": …, "recherches": …, "compteurs": …, "photos": …}` pour nommer une ressource à part. Sans nom donné, chacune s'appelle `<préfixe>-<rôle>`. Four Seasons s'écrit `{"prefixe": "fsp", "photos": "fourseasonsproperties-photos"}` ;
- `modules` : les modules allumés, `biens` toujours compris. Chacun peut en demander d'autres (`templates/myproperties/gestion/modules.mjs`) ;
- `sites` : un par projet Pages, chacun avec sa clé, son `projet`, son `domaine` (un nom d'hôte, comme ceux de `anciens_domaines` et `pages_dev`), `public`, `gestion`, `porte`, `mapbox`, sa devise et ses localités. Deux sites ne partagent ni clé, ni projet, ni domaine. Quand aucun site n'a la gestion, le projet `<cle>-gestion` lui est réservé. Pour le site qui a la gestion, `pages_dev` vaut par défaut `<projet>.pages.dev`, que le worker renvoie au domaine.

Retirer la ligne `"exemple": true` : un client marqué ainsi ne s'ouvre qu'à blanc et le workflow ne le déploie jamais.

Sous `clients/<cle>/statique/`, les fichiers propres au client, copiés par-dessus le gabarit : les logos de `images/charte/` (ceux que `logo` nomme), le favicon et l'icône d'écran d'accueil. Seuls `css/`, `js/`, `fonts/` et `images/` y sont permis : un autre chemin, `_worker.js` par exemple, arrête la préparation du déploiement. L'image d'aperçu des partages va à la racine du dossier, sous le nom que donne `apercu_source`.

Vérifier le fichier :

```bash
node --input-type=module -e 'import { lireClient, valider } from "./scripts/site-config.mjs"; console.log(valider(lireClient("<cle>")))'
```

`[]` : le fichier est complet. Sinon, chaque champ manquant ou mal formé est nommé.

## 2. La commande, à blanc

```bash
node scripts/nouveau-client.mjs <cle> --a-blanc
```

Elle affiche, sans rien lancer, dans l'ordre :

1. les bases D1 `<préfixe>-annonces`, `<préfixe>-recherches` et `<préfixe>-compteurs`, l'espace R2 `<préfixe>-photos` ;
2. un projet Pages par site, et un projet `<cle>-gestion` quand aucun site n'a la gestion ;
3. le schéma des annonces, appliqué à la base des annonces, et celui des compteurs des accès, à la base des compteurs ;
4. sur chaque projet, ses liaisons et ses variables, en production seulement : un déploiement de préversion n'en reçoit aucune. `ANNONCES` va à la base des annonces, `RECHERCHES` à celle des recherches, `COMPTEURS` à celle des compteurs, `PHOTOS` à l'espace des photos, `ALIX` (avec le module `alix`) au service nommé dans `alix.service`. Le projet qui porte la gestion reçoit les liaisons des modules allumés, `ANNONCES_SOURCE=d1` et `RENDU=d1`. Un projet sans gestion ne reçoit que ce que lit le worker public (`PUBLIC` dans `templates/myproperties/gestion/modules.mjs`) et `RENDU=d1` : jamais `RECHERCHES` ;
5. le Worker des tâches, `<préfixe>-taches` : sa configuration, tirée du modèle `workers/taches/wrangler.jsonc`, liée à la base des annonces (`ANNONCES`) et à l'espace des photos (`PHOTOS`), puis `wrangler deploy --config` (voir « Le Worker des tâches ») ;
6. projet par projet, les secrets à poser, puis les réglages facultatifs.

`RENDU` et `ANNONCES_SOURCE` sont des variables en clair, jamais des secrets : le workflow de déploiement lit la valeur de `RENDU` avant de déployer, et un secret ne la donne pas.

À blanc, la commande ne voit pas le compte : chaque création y figure, même pour une ressource qui existe déjà.

## 3. La commande, pour de vrai

Il faut `wrangler` dans le `PATH`, connecté au compte, et dans l'environnement `CLOUDFLARE_API_TOKEN` (Pages, D1, R2 et Workers en écriture) et `CLOUDFLARE_ACCOUNT_ID`. Les liaisons passent par l'API Pages : `wrangler` n'a pas de commande pour lier une ressource à un projet Pages.

```bash
node scripts/nouveau-client.mjs <cle>
```

Une ressource qu'un projet du client lie déjà est gardée : la commande se relance sans rien casser. Elle s'arrête avant la première création, sans rien changer :

- sur un projet, une base, l'espace des photos, le Worker des tâches ou le service d'Alix qui figure dans le `client.json` d'un autre client, à blanc aussi ;
- sans `--bascule`, sur une base ou un espace des photos qui existe déjà sur le compte sans qu'un projet du client le lie ;
- sur un projet existant dont une liaison voulue pointe vers une autre ressource, ou dont `ANNONCES_SOURCE` ou `RENDU`, déjà posée, vaut autre chose que `d1` ;
- sans `--bascule`, sur un projet existant déjà déployé dont `RENDU` ne vaut pas `d1`, c'est-à-dire un client en service.

## La bascule d'un client en service

```bash
node scripts/nouveau-client.mjs fourseasons --a-blanc --bascule
node scripts/nouveau-client.mjs fourseasons --bascule
```

`--bascule` crée ce qui manque, garde l'existant et pose les liaisons, sans `RENDU` ni `ANNONCES_SOURCE`. C'est la seule façon d'ouvrir Four Seasons : `fsp-annonces` et `fsp-compteurs` y sont créées.

Le Worker des tâches (`fsp-taches`) y est affiché sans être déployé. Déployé avant l'import, il rangerait le taux dans la base, et l'import la refuserait comme « déjà en service ». Il part après l'import, une fois `ANNONCES_SOURCE` et `RENDU` à `d1` sur les projets : la commande relancée sans `--bascule`.

## Le Worker des tâches

`workers/taches/index.mjs`, sans adresse, lancé par ses crons (en UTC) :

- la sauvegarde de nuit, à 3 h à Genève : les deux crons `0 1 * * *` (l'été) et `0 2 * * *` (l'hiver) tournent, seul celui où il est 3 h à Genève sauvegarde. Les fichiers que la base tient, et le taux, vont dans l'espace des photos sous `sauvegardes/annonces/AAAA-MM-JJ.json`, en `{chemin: texte}`. Une sauvegarde de plus de 90 jours, lus sur la date de la clé, s'efface ;
- le taux de la BCE, à `30 15 * * 1-5` : rangé dans la base sous `taux` (`{date, EUR, AED}`), il refait les pages des sites. Un taux illisible ne remplace pas l'ancien.

Tant que la base n'a pas reçu d'import, le Worker ne fait rien.

La sauvegarde contient en clair les clés des mandats confidentiels : l'espace des photos ne doit pas avoir d'accès public (adresse `r2.dev`).

`workers/taches/wrangler.jsonc` est un modèle, sans nom de client ni identifiant. La commande en écrit une copie dans un dossier temporaire, avec le code et le `site.mjs` du client, la déploie, puis efface le dossier. Pour mettre le Worker à jour après un changement de son code, relancer `node scripts/nouveau-client.mjs <cle>`.

Recharger une sauvegarde : aucune route ne le fait. Le fichier se passe tel quel à `chargerD1(db, textes, sites)` (`templates/myproperties/gestion/annonces-d1.mjs`), qui remplace les annonces et les documents de la base.

## 4. Les secrets

La commande liste, sans valeur et projet par projet, les secrets demandés par les modules allumés, puis les réglages facultatifs (ceux qui ont une valeur par défaut, ou dont la gestion se passe). Chacun se pose sur le projet sous lequel il est listé :

```bash
wrangler pages secret put <NOM> --project-name=<projet>
```

Un projet sans gestion n'a que les secrets du worker public : `GESTION_SECRET`, `GESTION_COMPTES` et `GESTION_ALIX_COMPTES` ne vont qu'au projet qui porte la gestion. `MAPBOX_TOKEN` n'est demandé que sur le projet d'un site qui a `mapbox: true`. `GESTION_SECRET` et `ACCES_SECRET` font 32 caractères au moins, et `ACCES_SECRET` est le même sur tous les projets du client. Sans `GESTION_SECRET` ni `GESTION_COMPTES`, la gestion répond 503.

## 5. Le premier compte de gestion

```bash
node scripts/gestion-compte.mjs <courtier> <e-mail> admin
```

Le mot de passe se tape à l'invite et n'est écrit nulle part. L'entrée qui sort va dans le tableau JSON de `GESTION_COMPTES`, posé comme secret à l'étape 4.

## 6. Le premier déploiement

Dans GitHub, Actions, « Déployer les sites des clients », Run workflow, sur `main`, avec la clé du client, et au besoin celle d'un seul de ses sites. Le workflow refuse un projet dont `RENDU` ne vaut pas `d1` en production ; lancé depuis une autre branche, il prépare et essaie sans déployer.

## 7. Le nom de domaine

Dans le tableau de bord Cloudflare, Workers & Pages, le projet, Custom domains : ajouter le `domaine` de chaque site, et `gestion.hote` sur le projet qui porte la gestion. Les anciens domaines (`anciens_domaines`) s'ajoutent au même projet que le site : le worker les renvoie au domaine, en 301 ou 302 selon `renvoi`.

## Limites connues

- Les habillages d'accueil et de fiche portent encore le nom et la mesure d'audience de Four Seasons en dur (décision 12.10). Les pages 401 et 404 sont déjà au nom du client.
- `css/couleurs.css` du client n'est chargé par aucune page.
- Les scripts de `templates/statique/js` nomment Four Seasons dans leurs en-têtes, en commentaire.
- Chez un client sans le module `contacts`, l'entrée Contacts du menu s'affiche un instant, le temps que `/donnees` réponde.
- Les empreintes `?v=` se calculent sur `templates/myproperties/`. `tests/preparer-site-parite.test.mjs` garde leur accord avec la référence.
- Le projet `<cle>-gestion` est créé et lié, mais rien ne le déploie : le workflow ne déploie que les projets des sites. À régler avant le premier client.
- Le workflow de déploiement ne déploie pas le Worker des tâches, et la commande le déploie avec le `wrangler` du `PATH`, sans version épinglée.
- La partie accès de la gestion garde les sites de Four Seasons en dur : `PORTES`, `SITE_PRINCIPAL`, `VERROUS` et `siteDe` dans `gestion/acces.mjs`, `SITES_PERSONNES` dans `gestion/personnes.mjs`, `SITES`, `DEVISE_SITE`, `LIEUX` et `REGLAGES` dans `gestion/app/socle.js`, et `gestion/app/fenetres.js`. Chez un autre client, le verrou, la porte et les accès nominatifs ne se règlent donc pas. À faire avant le premier client qui a la gestion.
