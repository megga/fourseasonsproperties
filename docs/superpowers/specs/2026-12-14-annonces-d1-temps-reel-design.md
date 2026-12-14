# Les annonces dans D1, les sites à jour en une seconde

Design du 14.12.2026, voie B retenue par Julien le même jour.

## Pourquoi

Quand Grégory change le nombre de chambres d'un bien dans la gestion, le site met aujourd'hui 6 à 7 minutes à le montrer. La PR #215 ramène ce délai à 2 à 3 minutes. Julien veut que les changements faits dans le CRM apparaissent sur les trois sites (Genève, Marbella, Dubaï) quasiment en temps réel.

Ce délai vient de l'architecture. Les annonces vivent dans `config/myproperties-objets.json`, dans le dépôt GitHub. La gestion et Alix l'écrivent par l'API GitHub (`gestion/depot.mjs`), et chaque enregistrement relance GitHub Actions. Les 17 scripts Python refont alors les pages statiques, puis Cloudflare Pages les publie.

## Objectifs

- Un changement des champs courants d'une annonce est visible sur les trois sites, en français et en anglais, moins de 5 secondes après l'enregistrement : prix, chiffres clés (surface, chambres, salles de bains, parkings), titre, adresse, accroche, détails, description.
- Une annonce masquée disparaît déjà des trois sites en 10 secondes : le cadenas écrit `acces/caches.json` dans R2, puis le worker retire la carte (`sansBiensCaches`) et rend 404 pour la fiche. Ce chemin reste tel quel, et ce design n'en ajoute pas un second.
- D1 devient la source des annonces pour la gestion et pour Alix.
- Les pages restent fabriquées par les 17 scripts Python, avec leurs contrôles (`verifie.py`, audits de traduction, accessibilité, référencement).
- L'historique des annonces se garde : qui a changé quoi, et quand.

## Non-objectifs

- Un nouveau bien, une photo ajoutée ou retirée, un changement de quartier, de catégorie ou de destination, ou une nouvelle plaquette PDF. Ces changements passent par la reconstruction, en 2 à 3 minutes (accepté par Julien).
- Les balises pour les moteurs (`<title>`, `meta description`, Open Graph, JSON-LD). La reconstruction les met à jour en 2 à 3 minutes.
- La réécriture des 17 scripts en JavaScript (c'était la voie A, écartée).

## Ce qui serait un échec, même si ça marche

- Une page dont une partie montre l'ancienne valeur et une autre la nouvelle : par exemple la carte en français à jour, mais pas la carte en anglais, ou pas la fiche. Ou une carte qui affiche le nouveau prix mais se trie et se filtre encore sur l'ancien (`data-prix`, `data-chambres`, `data-surface`, `data-cherche`).
- Un texte mis à jour à la volée qui ne s'écrit pas comme le texte fabriqué par Python. Ce texte passe par la typographie, les apostrophes, la mise en forme des chiffres et le choix des chiffres affichés (V2.10.3) : le rendu à la volée doit être identique, au caractère près.
- Un bien privé (`prive`, `cle_acces`) ou masqué qui réapparaît en public, même une seconde.
- Un site plus lent pour les visiteurs. Le surcoût visé est de moins de 30 ms par page quand rien n'a changé depuis la dernière reconstruction.
- La perte d'un enregistrement de Grégory, ou un écrasement silencieux quand deux personnes modifient la même annonce.

## Contraintes

- Une ligne D1 ne peut pas dépasser 2 Mo, et le fichier pèse 2,7 Mo. Il faut donc une ligne par annonce : la plus grosse fait 23,7 ko, la moyenne 10,4 ko, pour 205 annonces. Le reste du fichier (`courtiers`, `facettes`, `masquees`) tient en 31 ko. `config/myproperties-photos-r2.txt` pèse 214 ko.
- Toutes les écritures passent aujourd'hui par `lire` et `modifierDepot` (`gestion/depot.mjs`), et les appelants donnent un `modifier(textes)` qui travaille sur le texte entier du fichier. Garder cette interface évite de toucher aux appelants : gestion, Alix, traduction automatique (#153).
- Trois projets Pages servent les sites : `myproperties-preview` (Genève et la gestion), `fsp-marbella` et `fsp-dubai`. Le même `_worker.js` sert les trois, avec `SITE_PUBLIC` et `GESTION_ACTIVE` posés au déploiement.
- Les trois sites servent une seule famille de gabarits : la grille `mb-carte` et la fiche de `myproperties-site-marbella.py` et de `myproperties_marbella_fiche.py`. Genève la reçoit avec `--destination suisse`. Les pages `pf-*` de `templates/myproperties` sont fabriquées, mais elles ne partent pas. Chaque page existe en français et en anglais (`en/`).
- Les pages servies sont refaites au déploiement, sur une copie (`_site`), par `site-marbella.py` puis `mise-en-ligne.py`, une fois pour chaque site. Elles ne sont pas commitées. `mise-en-ligne.py` doit laisser passer les nouveaux attributs.
- Sur Marbella et Dubaï, le prix en francs se calcule au build, avec le taux BCE du jour (`DEVISES.attributs`).
- La gestion écrit aussi `config/myproperties-pages.json`, `config/myproperties-articles.json` et `config/myproperties-chassis.json`. La suppression d'un bien écrit quatre fichiers dans un seul commit (`actions.mjs`, ligne 317).
- Julien modifie parfois `config/myproperties-objets.json` par une PR : trois fois depuis le 20.11.2026, la dernière avec la V2.10.3.

## Les approches

| | A. Tout fabriqué par le worker | B. D1 source, pages statiques corrigées à la volée (retenue) |
|---|---|---|
| Délai, champs courants | 1 s | 1 s |
| Délai, nouveau bien ou photo | 1 s | 2 à 3 min |
| Travail | Réécrire les 17 scripts en JS, plusieurs semaines | Une couche D1 dans `depot.mjs`, un export vers Git, une correction à la volée dans le worker |
| Contrôles existants | À refaire | Gardés |
| Risque principal | Régressions de rendu, de référencement et de traduction | Un écart entre le rendu à la volée et le rendu Python |

Julien a retenu B le 14.12.2026, et accepté les 2 à 3 minutes pour les nouveaux biens et les photos.

## La conception

### 1. Les tables D1

Une base à part, `fsp-annonces`, liée sous le nom `ANNONCES` aux trois projets Pages. C'est mon choix : les sites publics n'ont pas accès à la base des notes et des recherches de Grégory (`fsp-recherches`).

- `annonces(slug TEXT PRIMARY KEY, donnee TEXT NOT NULL, rang INTEGER NOT NULL, version INTEGER NOT NULL, modifie INTEGER NOT NULL)`. `donnee` est l'objet JSON de l'annonce, tel qu'il est dans le fichier. `rang` garde l'ordre du tableau `annonces`. `modifie` est l'heure de la dernière écriture, en millisecondes. Un index porte sur `modifie`.
- `masquees`, sur le même modèle, pour le tableau `masquees` (5 lignes aujourd'hui).
- `documents(chemin TEXT PRIMARY KEY, texte TEXT NOT NULL, version INTEGER NOT NULL)`. On y range le reste de l'objet (`courtiers`, `facettes`) sous `objets:reste`, ainsi que tous les autres fichiers que la gestion écrit : `photos-r2.txt` (214 ko), `pages.json` (30 ko), `articles.json` (157 ko) et `chassis.json` (12 ko). Une action qui touche plusieurs fichiers reste donc un seul `db.batch()`, et l'export les commite ensemble.
- `journal(id INTEGER PRIMARY KEY, quand INTEGER, auteur TEXT, message TEXT, slug TEXT, avant TEXT, apres TEXT)`. Une ligne par annonce modifiée, avec le même message que le commit d'aujourd'hui.
- `export(cle TEXT PRIMARY KEY, valeur TEXT)`. On y garde le dernier `modifie` exporté vers Git, et l'état du dernier export.

### 2. `depot.mjs` lit et écrit D1

- `lire(config, github, chemins)` garde sa signature. Il reconstruit le texte de `config/myproperties-objets.json` depuis D1 : il assemble les annonces dans l'ordre de `rang`, les masquées et le reste, avec la mise en forme de `versJson`. Il rend les autres fichiers depuis `documents`. Le `sha` rendu devient une empreinte de la donnée, par exemple `v<somme des versions>`. Les appelants s'en servent déjà comme d'un jeton opaque (`attendu`).
- `modifierDepot` garde sa signature. Après `modifier(textes)`, il compare l'ancien et le nouvel objet, annonce par annonce, et n'écrit que ce qui a changé. Il passe par un `db.batch()`, qui réussit ou échoue en entier. Chaque ligne écrite pose `version = version + 1` avec la condition `WHERE version = ?`. Si une condition ne tient pas, rien n'est écrit, `modifier` est rejoué, trois fois au plus, puis il rend 409, comme aujourd'hui. Le journal s'écrit dans le même lot.
- Une variable `ANNONCES_SOURCE` vaut `d1` ou `git`. Avec `git`, le code d'aujourd'hui tourne tel quel. Elle sert à la bascule et au retour en arrière.

### 3. L'export vers Git, juste après

Après une écriture réussie, `ctx.waitUntil` lance l'export. Il relit tout D1, refait les fichiers et les commite par le chemin d'aujourd'hui (`ecrire`), avec l'auteur et le message de l'enregistrement. La chaîne de la PR #215 refait alors les pages. Le bot recommite « Pages régénérées » après chaque build et déplace donc la branche. L'export repart alors de la tête du moment et réessaie : il ne touche que `config/`, ce qui évite tout conflit de contenu.

- L'export écrit toujours l'état complet de D1. Un export manqué se rattrape donc au suivant.
- S'il échoue, `export.etat` le note avec l'heure. Le prochain enregistrement le refait. La gestion peut afficher « site complet en retard » (à décider plus tard, hors de ce design).
- Le `modifie` le plus récent exporté s'écrit dans le fichier, sous une clé `export_modifie` à la racine de l'objet. Les scripts Python le recopient dans chaque page, `<meta name="fsp-donnees" content="<modifie>">`.

### 3 bis. Les PR de Julien sur `config/` passent dans D1

Julien a choisi le 14.12.2026 de garder ses PR sur le fichier des annonces : elles s'importent dans D1.

- Chaque commit de l'export porte une ligne finale `Export-D1: <modifie>`. Un commit sur `config/` qui ne la porte pas vient d'une PR.
- Un job du workflow de déploiement, sur un push vers main, repère ces commits. Il compare chaque fichier de `config/` avant et après le push, annonce par annonce, et calcule ce que la PR a changé. Il ne compare pas avec la tête du moment.
- Il écrit ces changements dans D1 par l'API HTTP de D1, avec le jeton Cloudflare du dépôt, qui doit avoir le droit D1. Chaque annonce s'écrit sous condition : elle n'a pas changé dans D1 depuis le dernier export que la PR avait sous les yeux. Le journal note « PR #n, Julien ».
- Si Grégory a modifié entre-temps la même annonce, rien n'est écrit pour elle. Le job échoue et nomme l'annonce et les deux versions : c'est à Julien de reprendre la main. Les autres annonces de la PR passent.
- Une fois l'import fait, les sites montrent le changement en une seconde, comme pour un enregistrement de la gestion. L'export suivant réécrit le même contenu.

### 4. La correction à la volée dans le worker

Les scripts Python posent sur chaque zone vivante deux attributs : `data-bien="<slug>"` et `data-vif="<champ>"`. Les zones sont le prix, chaque chiffre clé, le titre, l'adresse, l'accroche, la liste des détails et la description, sur la carte `mb-carte` et sur la fiche, en français et en anglais. Le worker met aussi à jour les attributs de tri et de recherche de la carte (`TRI.attributs`, `data-cherche`). `mise-en-ligne.py` garde ces attributs. Le build pose le taux de change dans la page (`<meta name="fsp-taux">`), et le worker s'en sert pour le prix converti.

Pour chaque page HTML servie, le worker :

1. Lit `fsp-donnees` dans la page (le build le pose aussi en en-tête d'asset, à décider par le constructeur).
2. Fait `SELECT slug, donnee FROM annonces WHERE modifie > ?` avec cette valeur, plus la même requête sur `masquees`. Dans le cas courant, il n'y a rien : la page part telle quelle, avec un seul aller-retour D1, mis en cache 2 s dans la mémoire de l'isolat.
3. S'il y a des annonces plus récentes, `HTMLRewriter` remplace le contenu des zones `data-bien` concernées par le rendu JavaScript de la nouvelle valeur.
4. Le masquage et les biens privés ne changent pas : ils restent au cadenas (`acces/caches.json`) et à `BIENS_PROTEGES`. Passer un bien en privé, ou le rendre public, est un changement de structure, qui attend la reconstruction. Le cadenas retire sa carte en 10 secondes, comme aujourd'hui.

Le rendu JavaScript vit dans un module partagé, `rendu-vif.mjs`. Il reprend exactement ce que font les scripts Python sur ces zones : typographie, nombres, choix des chiffres de la carte, version anglaise depuis `en`.

### 5. La garde du rendu identique

C'est le test principal. Pour les 205 annonces, les trois sites et les deux langues, il prend chaque zone `data-vif` des copies `_site` fabriquées au déploiement et la compare au rendu de `rendu-vif.mjs` sur la même donnée et le même taux, au caractère près. Il entre dans `npm test`, et il tourne aussi dans la reconstruction. Un écart arrête le déploiement.

Pour une zone que le test ne peut pas couvrir, il n'y a pas de correction à la volée : elle attend la reconstruction. Mieux vaut un délai qu'un texte faux.

### 6. La bascule

1. Créer `fsp-annonces` et la lier aux trois projets.
2. Un script `scripts/annonces-vers-d1.mjs` charge le fichier actuel dans D1. Il le relit ensuite par `lire` et vérifie que le texte rendu est identique, octet pour octet, à `config/myproperties-objets.json`.
3. Déployer avec `ANNONCES_SOURCE=git`. Les attributs sont posés, mais les sites ne corrigent encore rien.
4. Passer à `d1` hors des heures de Grégory. Le retour en arrière consiste à repasser à `git` : l'export a gardé le fichier à jour.

Le travail commence une fois la PR #215 fusionnée : l'export s'appuie sur sa chaîne.

## Décidé par Julien

- La voie B (14.12.2026).
- 2 à 3 minutes pour un nouveau bien, une photo ou un changement de structure (14.12.2026).
- Les PR sur `config/` restent permises et s'importent dans D1, et un conflit avec un enregistrement de Grégory arrête l'import de l'annonce en cause (14.12.2026).

## Mes choix, à corriger si besoin

- Une base `fsp-annonces` à part, plutôt que `fsp-recherches`.
- Les balises pour les moteurs attendent la reconstruction.
- L'historique est double : le journal D1, et les commits de l'export, qui continuent comme aujourd'hui.
- Une zone non couverte par la garde attend la reconstruction.
- Tous les fichiers que la gestion écrit passent dans D1, pas seulement les annonces.
- Le masquage et les biens privés gardent leur chemin d'aujourd'hui.

## Laissé au constructeur

- Le nom exact des attributs et la liste finale des zones, à partir des gabarits.
- La façon dont le worker connaît le `modifie` d'une page : balise meta ou en-tête.
- Le découpage de `rendu-vif.mjs` entre la carte et la fiche.
- Les tests de concurrence de `modifierDepot` sur un D1 local (Miniflare), sur le modèle de `tests/gestion-annonces.test.mjs` et de `notes-d1.mjs`.
