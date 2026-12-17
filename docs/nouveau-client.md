# Ouvrir un nouveau client

Un client tient dans un dossier, `clients/<cle>/`, et s'ouvre par une commande. Aucune ligne de code ne change. Le client d'exemple, `clients/exemple/`, sert de modèle : un site public à Nyon, en francs suisses, avec les modules `biens`, `sites` et `contacts`.

## 1. Le dossier du client

Copier `clients/exemple/` sous la clé du client (minuscules, chiffres et tirets, sans tiret en tête, 40 caractères au plus), puis remplir `client.json`. Sa `cle` est le nom du dossier.

- `cle`, `nom`, `depot`, `courriel_gestion`, `gestion.hote` (l'adresse de la gestion), `traduction.contexte`, `resume_facette_en` (avec `{quoi}`), `mots_faibles`, `alix.service` ;
- `mesure_audience`, facultatif : l'identifiant `G-…` de la mesure d'audience ;
- `ressources`, facultatif : le préfixe des ressources (la clé par défaut), ou un objet `{"prefixe": …, "annonces": …, "recherches": …, "photos": …}` pour nommer une ressource à part. Sans nom donné, chacune s'appelle `<préfixe>-<rôle>`. Four Seasons s'écrit `{"prefixe": "fsp", "photos": "fourseasonsproperties-photos"}` ;
- `modules` : les modules allumés, `biens` toujours compris. Chacun peut en demander d'autres (`templates/myproperties/gestion/modules.mjs`) ;
- `sites` : un par projet Pages, chacun avec sa clé, son `projet`, son `domaine`, `public`, `gestion`, `porte`, `mapbox`, sa devise et ses localités. Deux sites ne partagent ni clé, ni projet, ni domaine. Quand aucun site n'a la gestion, le projet `<cle>-gestion` lui est réservé.

Retirer la ligne `"exemple": true` : un client marqué ainsi ne s'ouvre qu'à blanc et le workflow ne le déploie jamais.

Sous `clients/<cle>/statique/`, les fichiers propres au client, copiés par-dessus le gabarit : les logos de `images/charte/` (ceux que `logo` nomme), le favicon et l'icône d'écran d'accueil. L'image d'aperçu des partages va à la racine du dossier, sous le nom que donne `apercu_source`.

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

1. les bases D1 `<préfixe>-annonces` et `<préfixe>-recherches`, l'espace R2 `<préfixe>-photos` ;
2. un projet Pages par site, et un projet `<cle>-gestion` quand aucun site n'a la gestion ;
3. le schéma des annonces, appliqué à la base des annonces ;
4. sur chaque projet, les liaisons des modules allumés et les variables `ANNONCES_SOURCE=d1` et `RENDU=d1`, en production seulement : un déploiement de préversion n'en reçoit aucune. `ANNONCES` va à la base des annonces, `RECHERCHES` et `COMPTEURS` à celle des recherches, `PHOTOS` à l'espace des photos, `ALIX` (avec le module `alix`) au service nommé dans `alix.service` ;
5. le Worker des tâches, à venir (tâche 14) ;
6. les secrets à poser, puis les réglages facultatifs.

À blanc, la commande ne voit pas le compte : chaque création y figure, même pour une ressource qui existe déjà.

## 3. La commande, pour de vrai

Il faut `wrangler` dans le `PATH`, connecté au compte, et dans l'environnement `CLOUDFLARE_API_TOKEN` (Pages, D1 et R2 en écriture) et `CLOUDFLARE_ACCOUNT_ID`. Les liaisons passent par l'API Pages : `wrangler` n'a pas de commande pour lier une ressource à un projet Pages.

```bash
node scripts/nouveau-client.mjs <cle>
```

Une ressource qui existe déjà est gardée : la commande se relance sans rien casser. Elle s'arrête avant la première création, sans rien changer :

- sur un projet qui figure dans le `client.json` d'un autre client, à blanc aussi ;
- sur un projet existant dont une liaison voulue pointe vers une autre ressource, ou dont `ANNONCES_SOURCE` ou `RENDU`, déjà posée, vaut autre chose que `d1` ;
- sans `--bascule`, sur un projet existant déjà déployé dont `RENDU` ne vaut pas `d1`, c'est-à-dire un client en service.

## La bascule d'un client en service

```bash
node scripts/nouveau-client.mjs fourseasons --a-blanc --bascule
node scripts/nouveau-client.mjs fourseasons --bascule
```

`--bascule` crée ce qui manque, garde l'existant et pose les liaisons, sans `RENDU` ni `ANNONCES_SOURCE`. C'est la seule façon d'ouvrir Four Seasons : seule `fsp-annonces` y est créée.

## 4. Les secrets

La commande liste, sans valeur, les secrets demandés par les modules allumés, puis les réglages facultatifs (ceux qui ont une valeur par défaut, ou dont la gestion se passe). Chacun se pose sur chaque projet :

```bash
wrangler pages secret put <NOM> --project-name=<projet>
```

`MAPBOX_TOKEN` n'est demandé que si un site a `mapbox: true`. `GESTION_SECRET` fait 32 caractères au moins. Sans `GESTION_SECRET` ni `GESTION_COMPTES`, la gestion répond 503.

## 5. Le premier compte de gestion

```bash
node scripts/gestion-compte.mjs <courtier> <e-mail> admin
```

Le mot de passe se tape à l'invite et n'est écrit nulle part. L'entrée qui sort va dans le tableau JSON de `GESTION_COMPTES`, posé comme secret à l'étape 4.

## 6. Le premier déploiement

Dans GitHub, Actions, « Déployer les sites des clients », Run workflow, avec la clé du client. Le workflow refuse un projet dont `RENDU` ne vaut pas `d1` en production.

## 7. Le nom de domaine

Dans le tableau de bord Cloudflare, Workers & Pages, le projet, Custom domains : ajouter le `domaine` de chaque site, et `gestion.hote` sur le projet qui porte la gestion. Les anciens domaines (`anciens_domaines`) s'ajoutent au même projet que le site : le worker les renvoie au domaine, en 301 ou 302 selon `renvoi`.

## Limites connues

- Les habillages d'accueil et de fiche portent encore le nom et la mesure d'audience de Four Seasons en dur (décision 12.10). Les pages 401 et 404 sont déjà au nom du client.
- `css/couleurs.css` du client n'est chargé par aucune page.
- Les scripts de `templates/statique/js` nomment Four Seasons dans leurs en-têtes, en commentaire.
- Chez un client sans le module `contacts`, l'entrée Contacts du menu s'affiche un instant, le temps que `/donnees` réponde.
- Les empreintes `?v=` se calculent sur `templates/myproperties/`. `tests/preparer-site-parite.test.mjs` garde leur accord avec la référence.
- Le projet `<cle>-gestion` est créé et lié, mais rien ne le déploie : le workflow ne déploie que les projets des sites. À régler avant le premier client.
- Le Worker des tâches n'existe pas encore (tâche 14).
