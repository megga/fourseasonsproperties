# Alix en panneau, lot 1 : le panneau et la conversation. Plan de tâches

> Pour les agents qui exécutent : chaque tâche part à un agent `megga-*` (une à la fois, Mac 16 Go), la session vérifie, teste et commite. Cases à cocher (`- [ ]`) pour le suivi.

**But :** depuis la gestion, le compte de Julien écrit à Alix dans un panneau et lit sa réponse, sur ordinateur et en 390×844 ; le compte de Greg ne voit rien de changé.

**Architecture :** un module `alix-panneau` dans le registre, et une liste de comptes rangée dans R2, lue à chaque requête. La gestion relaie `/api/gestion/alix/conversation` vers la porte (`/site/<client>/conversation`), qui relaie au noyau (`/site/conversation`), où le tour passe par `repondre_api` sur la personne gestionnaire reliée au compte. Le panneau est un script sans framework qui construit lui-même son bouton et son panneau.

**Dépôts :** `fourseasonsproperties` (branche `claude/alix-panneau-lot-1-4e5e19`) et `megga-agents` (worktree neuf depuis `origin/main`).

**Spec :** `docs/superpowers/plans/2026-12-18-alix-panneau-gestion.md` (sections « Mise en service », « Règles communes », « Lot 1 ») et la maquette « Alix dans la gestion » (planches `Main` et `iPhone`, notes « essai » et « textes »).

## Contraintes communes

- Greg ne voit rien : pour un compte hors liste, `index.html`, `/donnees`, `gestion/client.json`, `app/alix.js`, `app/alix.css` et les routes du module répondent octet pour octet comme quand le module est éteint.
- Rien ne change pour Alix sur WhatsApp ; les routes neuves du socle ne sont appelées que par le module.
- Libellés au mot près, tirés de la note « textes » : « Alix », « Alix, nouveau message », « Écrire à Alix », « Message à Alix », « Envoyer », « Conversation avec Alix », « Alix écrit », « Nouveau message d’Alix », « Aujourd’hui », « Hier », « Dicter », « Arrêter la dictée », « Vous : », « Alix : », « Aucun message ». Plus « Pas de réponse », donné par le plan. Aucun texte d'aide, pas de bouton « Copier ».
- Pas de tiret long, pas de « · » dans les textes ; un seul cadre bleu autour d'un élément qui a le focus ; 16 px au moins entre deux éléments.
- Le panneau est à l'admin connecté par cookie : `session.via === "alix"` et un courtier reçoivent 403.
- La clé du site ne suit jamais une redirection (`redirect: "manual"`) ; les réponses de conversation sont en `no-store`.
- Aucune donnée réelle de client dans un test, un commit ou une PR ; aucune ligne à la page Versions.

## Décisions de ce plan

1. **La liste de comptes est dans R2**, objet `acces/alix-panneau-comptes.json` du seau `PHOTOS`, forme `{"comptes": ["<courtier>"]}`. Le préfixe `acces/` n'est servi par aucune route publique (comme `acces/alix-reglages.json`). Lue à chaque requête qui en dépend, sans cache : retirer un compte prend effet à la requête suivante, sans redéploiement. Objet absent, illisible ou mal formé : liste vide, personne ne voit le panneau.
2. **Un compte de la liste est un courtier porté par un seul compte de `GESTION_COMPTES`.** Si deux comptes partagent ce courtier (le cookie ne porte que le courtier), aucun des deux ne passe : le verrou se ferme plutôt que de deviner.
3. **`index.html` ne change pas pour Greg.** Une seule ligne neuve, `<script src="app/alix.js"></script>`, en fin de liste ; `indexAvecModules` la retire quand le module est éteint, et `gestion()` la retire de la page servie à un compte hors liste. Le bouton et le panneau sont construits par `app/alix.js`, qui charge aussi `app/alix.css`. C'est un écart de forme au plan, qui mettait le bouton et le panneau dans `index.html`.
4. **Le compte envoyé au socle est le courtier de la session** (`gregory-lyonnet` pour Greg), jamais une valeur du corps. Le socle le relie à la personne gestionnaire par un réglage du client (`SITE_COMPTES`).
6. **Le compte est signé par la gestion** (Julien, 18.12.2026, après la relecture de sécurité : la clé du site est aussi posée sur les sites publics, elle ne suffit pas pour parler au nom d'un gestionnaire). En-tête `X-Gestion-Compte: v1:<compte>:<exp>:<signature>`, HMAC-SHA256 de `v1\n<compte>\n<exp>\n<METHODE>\n<empreinte>` (SHA-256 du texte pour un POST, vide pour un GET), échéance à 120 s. Clé `GESTION_PANNEAU_CLE` sur le seul projet de la gestion, même valeur en `SITE_PANNEAU_CLE` sur le socle, jamais la clé du site. Le compte ne passe plus ni dans l'URL ni dans le corps.
5. Marbella et Dubaï n'ont pas la gestion (`"gestion": false`) : leur copie n'a ni `gestion/index.html` ni les routes. Un test le vérifie.

## Points à surveiller (non couverts par la maquette)

- Une réponse d'Alix qui dépasse 90 s : la porte coupe, la gestion rend 502, le panneau dit « Pas de réponse ». Pas de nouvel essai automatique d'un POST : le tour a pu passer, un second ferait un message en double.
- Deux onglets ou WhatsApp en même temps : le noyau passe les tours d'une personne l'un après l'autre (`_a_son_tour`). Le panneau relit l'historique à l'ouverture, sans dédoublonner par le texte.
- Un message de 4 000 caractères tout juste passe ; 4 001 est refusé (400) avant tout appel au socle.
- Un compte retiré de la liste pendant que son panneau est ouvert : la route suivante rend 404, le panneau dit « Pas de réponse ».
- Un outil d'Alix qui envoie lui-même sur WhatsApp pendant un tour du panneau (fiche PDF) : à mesurer par l'agent du socle et à rapporter, sans changer l'outil (lot 4).

---

### Tâche 1. Les deux verrous

**Fichiers :**
- Modifier : `templates/myproperties/gestion/modules.mjs`, `templates/myproperties/gestion/serveur.mjs`, `templates/myproperties/gestion/app/socle.js` (`SCRIPTS_CHARGES`), `templates/myproperties/gestion/index.html` (la ligne du script), `templates/myproperties/gestion/modules/LISEZMOI.md`, `clients/fourseasons/client.json` (module allumé), `templates/myproperties/site.mjs` si le module y est recopié
- Créer : `templates/myproperties/gestion/alix-panneau.mjs` (la liste)
- Tester : `tests/modules.test.mjs`, nouveau `tests/gestion-alix-panneau.test.mjs`, ajouté à `npm test`

**Interfaces :**
- Produit : `MODULES["alix-panneau"]` = `{ routes: [re("\\/alix\\/(?:conversation|actions(?:\\/[^/]+(?:\\/annuler)?)?|a-traiter(?:\\/[^/]+)?)")], scripts: ["app/alix.js"], menu: [], demande: [], secrets: [...SOCLE_MEGGA], liaisons: ["PHOTOS"] }`.
- Produit : `alix-panneau.mjs` exporte `CLE_COMPTES = "acces/alix-panneau-comptes.json"`, `async comptesDuPanneau(env): Promise<Set<string>>` et `async panneauOuvert(env, config, session): Promise<boolean>` (module allumé, session par cookie sans `via`, rôle admin, courtier dans la liste et porté par un seul compte).
- Produit, dans `gestion()` : pour un compte qui n'a pas `panneauOuvert`, la route d'un module `alix-panneau` rend `json({erreur: "Introuvable."}, 404)` ; `/donnees` rend `client.modules` sans `alix-panneau` ; `/gestion/` et `/gestion/index.html` perdent la ligne du script ; `/gestion/client.json` perd `alix-panneau` ; `/gestion/app/alix.js` et `/gestion/app/alix.css` rendent 404.

- [ ] **Étape 1 : les tests qui échouent.** Dans `tests/gestion-alix-panneau.test.mjs`, deux tours de requêtes avec le même env et le même compte admin `gregory-lyonnet`, l'un avec `modules` sans `alix-panneau`, l'autre avec, liste R2 `{"comptes":["julien-essai"]}` :
  - `le compte de Greg ne voit rien` : pour `GET /gestion/`, `GET /api/gestion/donnees`, `GET /gestion/client.json`, `GET /gestion/app/alix.js`, `GET /gestion/app/alix.css`, `GET` et `POST /api/gestion/alix/conversation`, statut et corps identiques entre les deux tours.
  - `le compte de la liste voit le module` : avec un second compte `julien-essai` (admin), `/donnees` porte `alix-panneau`, `index.html` porte la ligne du script, `app/alix.js` rend 200.
  - `retrait immédiat` : la liste réécrite sans `julien-essai`, la requête suivante rend 404 sur la route et `/donnees` sans le module.
  - `liste absente ou illisible` : `{}`, `"x"`, objet absent, `{"comptes":"julien-essai"}` : personne ne passe.
  - `courtier partagé` : deux comptes au même courtier listé : aucun ne passe.
  - `Alix et le jeton` : une session `via: "alix"` (clé et `X-Gestion-Compte`) sur la route du module : 404 hors liste comme dans la liste.
  - `Marbella et Dubaï` : `composer(lireClient("fourseasons"), "marbella")` et `"dubai"` : `SITE.gestion === false`, et le worker de ces sites ne sert pas `/api/gestion/alix/conversation` (même réponse qu'aujourd'hui pour `/api/gestion/donnees`).
  Dans `tests/modules.test.mjs` : `ROUTES["alix-panneau"] = ["/alix/conversation", "/alix/actions", "/alix/actions/a1/annuler", "/alix/a-traiter", "/alix/a-traiter/t1"]`, « les neuf modules du design », `indexGenere({modules: liste sans alix-panneau})` sans `app/alix.js`.
- [ ] **Étape 2 :** `node tests/gestion-alix-panneau.test.mjs` et `node tests/modules.test.mjs` échouent sur les cas neufs.
- [ ] **Étape 3 :** coder le registre, `alix-panneau.mjs` et les gardes de `gestion()`. La garde des routes vient juste après la lecture de la session (avant, une session absente rend déjà 401, comme une route inconnue aujourd'hui). Le filtre d'`index.html` retire la ligne exacte `<script src="app/alix.js"></script>`, comme `indexAvecModules`.
- [ ] **Étape 4 :** les deux fichiers de test passent, puis `npm test` (voir « Vérifications »).
- [ ] **Étape 5 : commit** « Alix en panneau, lot 1 : le module alix-panneau et la liste de comptes ».

### Tâche 2. Le socle : `/site/conversation` (megga-agents)

**Fichiers (worktree neuf de megga-agents, branche `claude/alix-panneau-conversation`) :**
- Modifier : `noyau/app.py`, `porte/src/index.js`, la config du client (`noyau/config.py` ou l'endroit où vivent les réglages par client) pour le réglage qui relie un compte de la gestion à la personne gestionnaire
- Tester : `tests/test_site_conversation.py` (nouveau), `porte/test/api.test.js`

**Interfaces :**
- Produit : `POST /site/conversation` `{texte}` → `200 {reponse, id, quand}` ; `GET /site/conversation[?avant=]` → `200 {messages: [{id, de: "greg"|"alix", texte, quand}], suite}`, du plus ancien au plus récent, 30 par page, `suite` = l'`avant` de la page précédente ou `null`. `de: "greg"` pour tout message reçu de la personne, quel que soit son nom.
- Produit : clé du site par `site(requete)` (401) ; compte signé absent, faux ou échu (décision 6) : 403 ; compte absent du réglage ou relié à une personne qui n'est pas gestionnaire : 403 ; texte vide ou plus de 4 000 caractères : 400 ; débit dépassé : 429 avec `attente` ; tour en échec : 503 avec `reponse` (l'excuse).
- Produit : la porte sert `/site/:client/conversation` en GET et POST, sur le modèle de `journal`, avec un délai de 90 s vers le conteneur.

- [ ] **Étape 1 : tests qui échouent.** `tests/test_site_conversation.py` : `cle_refusee_401`, `compte_inconnu_403`, `compte_non_gestionnaire_403`, `tour_rendu` (la réponse vient de `repondre_api` sur la personne du réglage, et rien ne part par l'expéditeur WhatsApp), `historique_pagine` (35 messages : 30 puis 5, `suite` puis `null`), `debit_429`, `texte_4001_400`. `porte/test/api.test.js` : GET et POST relayés avec la clé, autre méthode 405, délai de 90 s.
- [ ] **Étape 2 :** les tests échouent.
- [ ] **Étape 3 :** coder. `repondre_api` est déjà le tour sans envoi WhatsApp ; l'historique se lit dans le fil de la personne. Rien de ce qui sert les messages WhatsApp ne change.
- [ ] **Étape 4 :** les tests du noyau et de la porte passent en entier.
- [ ] **Étape 5 :** rapporter ce que les outils d'Alix envoient d'eux-mêmes pendant un tour par API (fiche PDF, vidéo), sans rien y changer.
- [ ] **Étape 6 : commit**, poussé, PR non fusionnée.

### Tâche 3. La route de la gestion

**Fichiers :**
- Modifier : `templates/myproperties/gestion/alix.mjs`, `templates/myproperties/gestion/socle.mjs` (le commentaire des routes)
- Tester : `tests/gestion-alix-conversation.test.mjs` (nouveau), ajouté à `npm test`

**Interfaces :**
- Consomme : la tâche 1 (la garde du module est faite avant `alixRoute`) et l'interface de la porte de la tâche 2.
- Produit : `relevantDAlix` accepte `/alix/conversation`. `POST {texte}` → `200 {reponse, id, quand}` ; `GET ?avant=` → `200 {messages, suite}`. Erreurs : 403 « Réservé à l'administrateur de l'agence. », 503 sans socle réglé, 400 texte vide ou de plus de 4 000 caractères, 502 `{erreur, reessayer: true}` si la porte est injoignable ou rend 5xx, 502 sans `reessayer` sur 401, 429 relayé avec `attente`.

- [ ] **Étape 1 : tests qui échouent**, sur le modèle de `tests/gestion-alix.test.mjs` : `admin seul` (courtier 403, `via: "alix"` 403), `503 sans réglage`, `le compte vient de la session` (un corps `{texte, compte: "autre"}` envoie `compte: "gregory-lyonnet"`), `texte borné` (4 000 passe, 4 001 rend 400 sans appel), `502 reessayer` (exception réseau, 503 de la porte), `clé jamais redirigée` (`redirect: "manual"`, une 302 de la porte rend 502), `no-store`, `historique borné` (champs inconnus retirés, `de` hors `greg|alix` écarté, `avant` numérique seulement).
- [ ] **Étape 2 :** ils échouent.
- [ ] **Étape 3 :** coder dans `alix.mjs`, à côté du journal.
- [ ] **Étape 4 :** ils passent.
- [ ] **Étape 5 : commit.**

### Tâche 4. Le panneau

**Fichiers :**
- Créer : `templates/myproperties/gestion/app/alix.js`, `templates/myproperties/gestion/app/alix.css`
- Tester : `tests/gestion-navigateur.test.mjs` (un parcours de plus, avec la porte simulée qui répond à `/conversation`)

**Interfaces :**
- Consomme : `allume("alix-panneau")` (`app/socle.js`), `api()` de `app/api.js`, la dictée existante (`window.Dictee`, `app/dictee.js`), la route de la tâche 3.
- Produit : rien pour les autres lots, sinon une fonction `ajouterMessage({de, texte, quand})` que les lots 2 et 5 réemploieront.

Ce que la maquette fixe et que l'agent reprend des classes `ax-*` de `Main.dc.html` et `iPhone.dc.html` : le bouton étoile en haut à droite, rempli bleu nuit quand le panneau est ouvert, qui ne bouge pas ; le panneau de 400 px sur ordinateur, la gestion resserrée à côté et utilisable ; sur iPhone, le panneau au-dessus de la barre du bas, la gestion qui recule d'un quart, le fond inerte ; les messages d'Alix sur le fond sans cadre, ceux de Greg en bulle ; « Aujourd’hui », « Hier » entre les jours ; les trois points pendant l'attente ; la réponse écrite mot à mot (environ 7 mots par seconde, un temps après une virgule ou un point, fondu sur les trois derniers mots, tout d'un coup si `prefers-reduced-motion`) ; Entrée ou « Envoyer » ; Échap ferme le panneau ; le focus rendu au champ après la réponse ; « Alix écrit » et « Nouveau message d’Alix » annoncés ; « Vous : », « Alix : » pour le lecteur d'écran ; le micro de la dictée, « Dicter » et « Arrêter la dictée » ; « Pas de réponse » quand la route rend une erreur. Rien du lot 2 et suivants (cartes, « À traiter », plus, loupe).

- [ ] **Étape 1 : test navigateur qui échoue** : connecté avec un compte de la liste, le bouton « Alix » existe ; un clic ouvre le panneau et met le focus dans le champ ; « Combien de biens à Cologny ? » puis Entrée affiche la bulle, puis la réponse de la porte simulée ; Échap ferme et rend le focus au bouton. Une porte qui rend 503 donne « Pas de réponse ». Connecté avec un compte hors liste, aucun bouton « Alix ». Même parcours en 390×844.
- [ ] **Étape 2 :** il échoue.
- [ ] **Étape 3 :** coder `alix.js` et `alix.css`.
- [ ] **Étape 4 :** le test passe, `npm run test:navigateur` en entier.
- [ ] **Étape 5 : commit.**

### Tâche 5. Vérification et PR

- [ ] `npm test` et `npm run test:navigateur` dans fourseasonsproperties ; les tests du noyau et de la porte dans megga-agents.
- [ ] La gestion servie en local avec une porte simulée, ouverte dans le navigateur de la session avec un compte de la liste, à 1440×900 et à 390×844 ; puis avec un compte hors liste : rien.
- [ ] Les deux branches poussées, une PR par dépôt, non fusionnées, sans ligne Versions. La PR de la gestion dit comment poser la liste (`wrangler r2 object put …/acces/alix-panneau-comptes.json`).

## Vérifications

- `npm test` s'arrête aujourd'hui à `tests/preparer-site.test.mjs` sans `beautifulsoup4` : le lancer avec `PYTHON=<interpréteur qui l'a>` ou installer `beautifulsoup4==4.15.0` dans un environnement à part.
