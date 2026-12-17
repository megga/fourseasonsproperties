# Ouvrir un nouveau client

Un client tient dans un dossier, `clients/<cle>/`, et s'ouvre par une commande. Aucune ligne de code ne change. Le client d'exemple, `clients/exemple/`, sert de modèle : un site public à Nyon, en francs suisses, avec les modules `biens`, `sites` et `contacts`.

## 1. Le dossier du client

Copier `clients/exemple/` sous la clé du client (minuscules, chiffres et tirets, 40 caractères au plus), puis remplir `client.json` :

- `cle`, `nom`, `depot`, `courriel_gestion`, `gestion.hote` (l'adresse de la gestion), `traduction.contexte`, `resume_facette_en` (avec `{quoi}`), `mots_faibles`, `alix.service` ;
- `mesure_audience`, facultatif : l'identifiant `G-…` de la mesure d'audience ;
- `modules` : les modules allumés, `biens` toujours compris. Chacun peut en demander d'autres (`templates/myproperties/gestion/modules.mjs`) ;
- `sites` : un par projet Pages, chacun avec sa clé, son `projet`, son `domaine`, `public`, `gestion`, `porte`, `mapbox`, sa devise et ses localités. Deux sites ne partagent ni clé, ni projet, ni domaine.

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

1. les bases D1 `<cle>-annonces` et `<cle>-recherches`, l'espace R2 `<cle>-photos` ;
2. un projet Pages par site, et un projet `<cle>-gestion` quand aucun site n'a la gestion ;
3. le schéma des annonces, appliqué à `<cle>-annonces` ;
4. sur chaque projet, en production, les liaisons des modules allumés et les variables `ANNONCES_SOURCE=d1` et `RENDU=d1`. `ANNONCES` va à `<cle>-annonces`, `RECHERCHES` et `COMPTEURS` à `<cle>-recherches`, `PHOTOS` à `<cle>-photos`, `ALIX` au service nommé dans `alix.service` ;
5. le Worker des tâches, à venir (tâche 14) ;
6. les secrets à poser.

## 3. La commande, pour de vrai

Il faut `wrangler` dans le `PATH`, connecté au compte, et dans l'environnement `CLOUDFLARE_API_TOKEN` (Pages, D1 et R2 en écriture) et `CLOUDFLARE_ACCOUNT_ID`. Les liaisons passent par l'API Pages : `wrangler` n'a pas de commande pour lier une ressource à un projet Pages.

```bash
node scripts/nouveau-client.mjs <cle>
```

Une ressource qui existe déjà est gardée : la commande se relance sans rien casser. Un projet déjà lié à d'autres ressources, ou dont `RENDU` ou `ANNONCES_SOURCE` vaut autre chose que `d1`, arrête tout avant la première création. C'est le cas des projets de Four Seasons, que cette commande n'ouvre pas.

## 4. Les secrets

La commande les liste selon les modules allumés, sans valeur. Chacun se pose sur chaque projet :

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
- Le projet `<cle>-gestion` est créé et lié, mais le workflow ne déploie que les projets des sites.
- Le Worker des tâches n'existe pas encore (tâche 14).
