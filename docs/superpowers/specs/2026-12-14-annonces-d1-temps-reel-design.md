# Les annonces dans D1, les sites à jour en une seconde

> Remplacé le 17.12.2026 par `2026-12-17-tout-cloudflare-multi-client-design.md` : Julien passe à la voie A (tout fabriqué par le worker) et prépare d'autres clients. Les sections 1 et 2 y sont reprises ; les sections 3 à 5 tombent.

Design du 14.12.2026, voie B retenue par Julien le même jour. Corrigé le 17.12.2026 : l'export vers Git est espacé, pour que les gestes de Grégory ne relancent plus GitHub Actions un par un (section 3), et les photos sont corrigées à la volée comme les champs (section 4 bis).

## Pourquoi

Quand Grégory change le nombre de chambres d'un bien dans la gestion, le site met aujourd'hui 6 à 7 minutes à le montrer. La PR #215 ramène ce délai à 2 à 3 minutes. Julien veut que les changements faits dans le CRM apparaissent sur les trois sites (Genève, Marbella, Dubaï) quasiment en temps réel.

Ce délai vient de l'architecture. Les annonces vivent dans `config/myproperties-objets.json`, dans le dépôt GitHub. La gestion et Alix l'écrivent par l'API GitHub (`gestion/depot.mjs`), et chaque enregistrement relance GitHub Actions. Les 17 scripts Python refont alors les pages statiques, puis Cloudflare Pages les publie.

## Objectifs

- Un changement des champs courants d'une annonce est visible sur les trois sites, en français et en anglais, moins de 5 secondes après l'enregistrement : prix, chiffres clés (surface, chambres, salles de bains, parkings), titre, adresse, accroche, détails, description.
- Une annonce masquée disparaît déjà des trois sites en 10 secondes : le cadenas écrit `acces/caches.json` dans R2, puis le worker retire la carte (`sansBiensCaches`) et rend 404 pour la fiche. Ce chemin reste tel quel, et ce design n'en ajoute pas un second.
- Les photos d'un bien suivent le même chemin, en moins de 5 secondes : une photo ajoutée ou retirée, l'ordre, la couverture, les légendes (section 4 bis). Ce sont les gestes les plus fréquents de Grégory : 203 de ses 304 enregistrements du 06.12 au 16.12.2026.
- D1 devient la source des annonces pour la gestion et pour Alix.
- Les pages restent fabriquées par les 17 scripts Python, avec leurs contrôles (`verifie.py`, audits de traduction, accessibilité, référencement).
- L'historique des annonces se garde : qui a changé quoi, et quand.
- Les gestes de Grégory ne relancent plus GitHub Actions un par un. Du 06.12 au 16.12.2026, ses 304 enregistrements ont fait 304 déploiements (591 minutes facturées) : le dépôt est privé, chaque minute compte.

## Non-objectifs

- Un nouveau bien, un changement de quartier, de catégorie ou de destination, un document, une vidéo, ou une nouvelle plaquette PDF. Ces changements passent par la reconstruction. Julien avait accepté 2 à 3 minutes ; avec l'export espacé, il faut compter 8 à 9 minutes (section 3, à valider).
- Les balises pour les moteurs (`<title>`, `meta description`, Open Graph, JSON-LD). Pour un changement courant, elles attendent l'export de la nuit (section 3) ; pour un changement de structure, la reconstruction qui le suit.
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
- Un projet Pages n'a pas de tâche planifiée (Cron Trigger) : `_worker.js` ne répond qu'aux requêtes. Tout ce qui doit partir plus tard, sans requête, demande un petit Worker à part.
- Le dépôt est privé : chaque minute de GitHub Actions est comptée. Une reconstruction coûte environ 2 minutes facturées.

## Les approches

| | A. Tout fabriqué par le worker | B. D1 source, pages statiques corrigées à la volée (retenue) |
|---|---|---|
| Délai, champs courants | 1 s | 1 s |
| Délai, photos | 1 s | 1 s (section 4 bis) |
| Délai, nouveau bien, document, vidéo | 1 s | 8 à 9 min (export espacé) |
| Déploiements GitHub Actions dus à Grégory | aucun | environ 1 sur 11 (27 au lieu de 304 du 06.12 au 16.12.2026), plus un la nuit |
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

### 3. L'export vers Git, espacé

Dans la première version de ce design, chaque enregistrement lançait aussitôt un export, donc un commit, donc une reconstruction. Le site aurait été plus rapide, mais GitHub Actions aurait tourné autant qu'aujourd'hui. L'export part désormais à deux moments seulement.

Un changement courant n'a pas besoin de reconstruction : le worker le montre déjà (sections 4 et 4 bis). Un changement courant ne touche que ce qui est corrigé à la volée : prix, chiffres clés, titre, adresse, accroche, détails, description, leur version anglaise, et les photos (`photos`, `en.photos`, `carte`). Il attend l'export de la nuit, qui ne sert qu'à garder Git à jour et à rafraîchir les balises pour les moteurs.

Un changement de structure en a besoin. C'est tout le reste : un nouveau bien, un document, une vidéo, un bien archivé, supprimé, passé en privé ou rendu public, un changement de quartier, de catégorie ou de destination. Il part 5 minutes après le dernier changement de structure. Grégory et Alix travaillent par rafales : un bien créé, puis ses documents. Les 5 minutes les regroupent en un seul export.

Mesure sur les 304 enregistrements de Grégory et d'Alix du 06.12 au 16.12.2026 : 203 touchent les photos, 45 les champs d'une annonce, 56 sont des changements de structure (28 documents, 21 biens créés, dont 20 par Alix, 4 vidéos, 2 archivages, 1 anglais retraduit). Avec 5 minutes d'attente, les 56 donnent 27 exports. Ces 27 exports, et un par nuit au plus, remplacent les 304 déploiements, environ 88 % de minutes en moins. Sans les photos à la volée, il en restait 37.

- `modifierDepot` classe chaque écriture. Il compare l'ancienne et la nouvelle annonce : si seuls les champs courants et les photos ont changé, l'écriture est courante, sinon elle est de structure. Une photo dont le nom ne commence pas par le slug du bien rend l'écriture de structure (section 4 bis, les portes). Une écriture sur un autre fichier (`pages.json`, `articles.json`, `chassis.json`, `photos-r2.txt`) est de structure. Il pose dans `export` la clé `structure_derniere` (l'heure de la dernière écriture de structure) et `a_exporter` (vrai dès qu'une écriture n'est pas encore exportée).
- Un petit Worker à part, `fsp-export`, lié à la même base `ANNONCES`, tourne chaque minute (Cron Trigger). Il exporte si une écriture de structure attend et que `structure_derniere` date de plus de 5 minutes. Chaque nuit à 3 h, heure de Genève, il exporte ce qui attend encore, même courant. Le reste du temps, il ne fait rien : une lecture D1 par minute.
- L'export écrit toujours l'état complet de D1, par le chemin d'aujourd'hui (`ecrire`), sous l'auteur du dernier enregistrement et un message qui liste les gestes regroupés (« 3 photos retirées, photos remises en ordre, 1 document ajouté sur l'annonce … »). La chaîne de la PR #215 refait alors les pages. Le bot recommite « Pages régénérées » et déplace la branche : l'export repart de la tête du moment et réessaie, sans conflit puisqu'il ne touche que `config/`.
- Un export manqué se rattrape au suivant. S'il échoue, `export.etat` le note avec l'heure, et `fsp-export` réessaie la minute suivante.
- Le `modifie` le plus récent exporté s'écrit dans le fichier, sous une clé `export_modifie` à la racine de l'objet. Les scripts Python le recopient dans chaque page, `<meta name="fsp-donnees" content="<modifie>">`. Le worker corrige donc, jusqu'à la nuit, tous les changements courants de la journée ; le surcoût reste celui d'un `HTMLRewriter` sur quelques zones.
- Une route réservée à l'administrateur, `POST /api/gestion/export`, lance l'export tout de suite. Elle sert avant un retour à `ANNONCES_SOURCE=git` (section 6), pour que Git ne perde aucun changement de la journée.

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

### 4 bis. Les photos à la volée

Ajouter, retirer ou remettre en ordre des photos, ou changer la couverture, fait 203 des 304 enregistrements de Grégory et d'Alix du 06.12 au 16.12.2026. Les fichiers sont déjà en ligne dès l'envoi : la gestion les range dans R2, et le worker sert `/images/<fichier>` depuis R2 quand le déploiement ne l'a pas (`fichier()`, `_worker.js`). Seules les pages les citent encore dans l'ancien état, et le worker peut les corriger comme un prix.

Les zones photo, posées par les scripts avec `data-bien` et `data-vif` :

- Sur la carte de la grille (`myproperties-site-marbella.py`, `carte()`) : l'image du visuel, `carte` sinon la première photo, avec son `alt`.
- Sur la fiche (`myproperties_marbella_fiche.py`) : la grande photo (`fm-une`), la vignette de l'accès à la galerie, l'aperçu de la vidéo et son affiche (deuxième photo), les six premières photos de la galerie, le bouton « Voir les n photos » (« View n photos » en anglais) et sa présence au-delà de six, la liste complète de la visionneuse (`<script id="fm-photos">`), et la photo du récapitulatif (celle du milieu, `photos[len // 2]`).
- Les plans, séparés des photos par leur nom (`<slug>-plan…`, `separe()`), avec leur nom d'étage tiré de la légende (`etage()`).
- Les légendes françaises (`photos[i][1]`) et anglaises (`en.photos`) dans les `alt`, page par page.

`rendu-vif.mjs` reprend ces règles telles quelles : la séparation des plans, le choix de la deuxième photo et de celle du milieu, l'échappement du JSON de la visionneuse (`</` devient `<\/`). La garde de la section 5 compare aussi ces zones, sur les 205 annonces.

Les portes. Sous le verrou d'un site ou pour un accès nominatif, le worker décide qu'une photo appartient à un bien par le manifeste fabriqué au déploiement (`biens_par_photo()`) ou, à défaut, par son nom (`biensDuFichier`). Une photo ajoutée depuis la dernière reconstruction n'est pas au manifeste : elle passe par son nom, que la gestion et Alix font toujours commencer par le slug du bien. Une photo dont le nom ne suit pas cette règle ne se corrige pas à la volée : l'écriture compte comme changement de structure, et la photo attend l'export. Un bien privé ou masqué ne se corrige jamais à la volée, comme pour les champs.

Ce qui attend la reconstruction : l'image Open Graph et le JSON-LD (les balises pour les moteurs), le manifeste lui-même, et la liste `config/myproperties-photos-r2.txt`.

Le surcoût. La liste de la visionneuse compte jusqu'à 64 photos : la réécrire tient dans le même passage d'`HTMLRewriter`, sans requête de plus que celle de la section 4.

### 5. La garde du rendu identique

C'est le test principal. Pour les 205 annonces, les trois sites et les deux langues, il prend chaque zone `data-vif` des copies `_site` fabriquées au déploiement et la compare au rendu de `rendu-vif.mjs` sur la même donnée et le même taux, au caractère près. Il entre dans `npm test`, et il tourne aussi dans la reconstruction. Un écart arrête le déploiement.

Pour une zone que le test ne peut pas couvrir, il n'y a pas de correction à la volée : elle attend la reconstruction. Mieux vaut un délai qu'un texte faux.

### 6. La bascule

1. Créer `fsp-annonces` et la lier aux trois projets.
2. Un script `scripts/annonces-vers-d1.mjs` charge le fichier actuel dans D1. Il le relit ensuite par `lire` et vérifie que le texte rendu est identique, octet pour octet, à `config/myproperties-objets.json`.
3. Déployer avec `ANNONCES_SOURCE=git`. Les attributs sont posés, mais les sites ne corrigent encore rien.
4. Passer à `d1` hors des heures de Grégory. Le retour en arrière consiste à lancer l'export (`POST /api/gestion/export`), puis à repasser à `git` : sans cet export, les changements courants de la journée resteraient dans D1 seulement.
5. Déployer `fsp-export` avec sa tâche chaque minute, et le jeton GitHub de la gestion en secret.

Le travail commence une fois la PR #215 fusionnée : l'export s'appuie sur sa chaîne.

## Décidé par Julien

- La voie B (14.12.2026).
- 2 à 3 minutes pour un nouveau bien, une photo ou un changement de structure (14.12.2026).
- Les PR sur `config/` restent permises et s'importent dans D1, et un conflit avec un enregistrement de Grégory arrête l'import de l'annonce en cause (14.12.2026).

## À valider par Julien (correction du 17.12.2026)

- L'export espacé : les changements de structure partent 5 minutes après le dernier, donc 8 à 9 minutes avant d'être en ligne, au lieu des 2 à 3 acceptées le 14.12.
- Les balises pour les moteurs d'un changement courant attendent la nuit.
- Un Worker à part, `fsp-export`, pour la tâche planifiée.
- Les photos corrigées à la volée (section 4 bis), donc une garde du rendu plus large : la galerie, la visionneuse et les plans s'ajoutent aux champs. C'est plus de travail à l'étape 2, pour le geste le plus fréquent de Grégory.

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
