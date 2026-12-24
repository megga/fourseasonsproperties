# Les modules de la gestion

Le registre est `gestion/modules.mjs`. Le socle (connexion, session, comptes et rôles, journal, `depot.mjs`, D1 et R2, déploiement) sert tous les clients. Les neuf modules d'aujourd'hui (`biens`, `sites`, `contacts`, `match`, `notes`, `dictee`, `fiche-pdf`, `alix`, `alix-panneau`) s'allument dans `modules` de `clients/<cle>/client.json`.

Pour chaque module, le registre donne :

- `routes` : ses routes d'API, sans le préfixe `/api/gestion`. Celle d'un module éteint rend 404 dans `gestion()` de `serveur.mjs`, avant le cadenas, la session et la lecture du corps.
- `scripts` : ses scripts de `gestion/index.html`. `scripts/site-config.mjs` retire ceux des modules éteints, sans toucher à l'ordre des autres.
- `menu` : les vues de l'application (`S.vue`) qu'il porte.
- `demande` : les modules sans lesquels il ne s'allume pas. `biens` est allumé chez tous les clients, l'application s'ouvrant sur le Portefeuille.
- `secrets` et `liaisons` : ce que `scripts/nouveau-client.mjs` fait poser et lier sur le projet qui porte la gestion. Un projet sans gestion n'en reçoit que la part que lit le worker public, `PUBLIC` dans le même fichier.

Ce fichier ne part dans aucun déploiement.

Chaque route et chaque script appartient au socle ou à un seul module : `tests/modules.test.mjs` le vérifie.

Dans l'application, `allume(nom)` (`app/socle.js`) dit si un module est allumé, d'après `/donnees`. Une entrée du menu, un panneau ou un appel qui touche un autre module passe par cette garde.

`alix-panneau` a un second verrou : allumé, il ne s'ouvre qu'aux comptes administrateurs de la liste rangée dans R2 (`acces/alix-panneau-comptes.json` du seau `PHOTOS`, `{"comptes": ["<courtier>"]}`), relue à chaque requête, et à un courtier porté par un seul compte de `GESTION_COMPTES`. Pour tout autre compte, `gestion()` répond comme si le module était éteint : `index.html` sans la ligne de `app/alix.js`, `/donnees` et `gestion/client.json` sans le module, `app/alix.js` et `app/alix.css` introuvables, ses routes en 404 (`gestion/alix-panneau.mjs`). Une session d'Alix ou du jeton ne passe jamais.

`envois` a le même verrou, avec sa propre liste (`acces/envois-comptes.json`, même forme, tout rôle, les requêtes d'Alix comprises, au nom du compte) : hors liste, le compte n'a ni l'onglet, ni ses fichiers, ni ses routes, et aucune relance ne se pose pour ses clients (`gestion/envois-comptes.mjs`).

`envoi-match` (un bien envoyé au client depuis Match) a le même verrou, avec sa propre liste (`acces/envoi-match-comptes.json`) : hors liste, ses routes et ses fichiers (`app/envoi-match.js`, `app/envoi-match.css`) rendent 404, l'écran Match est celui de toujours et l'accord du client aux messages WhatsApp ne paraît dans aucune réponse (`gestion/envoi-match-comptes.mjs`). Ouvert sans `envois`, un message remis s'inscrit quand même dans les envois du client, sans relance.

Les feuilles propres à un module (`app/notes.css`, `app/fiches.css`) restent chargées chez tous les clients pour l'instant (décision 11b.2).

## Un module ajouté plus tard

Il vit dans `gestion/modules/<nom>/` :

- `serveur.mjs` exporte `routes(request, env, config, session)`, qui rend une réponse, ou `null` pour une route qui n'est pas la sienne ;
- `ecran.js` porte son écran ;
- sa ligne va dans `MODULES` de `gestion/modules.mjs`, avec ses routes, ses scripts, son menu, ses dépendances, ses secrets et ses liaisons.

S'il a ses tables, elles vont dans la base du client et se créent au premier appel d'une de ses routes, jamais avant. Il n'importe que le socle et les modules qu'il demande.
