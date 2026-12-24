# Four Seasons Properties — contexte de reprise

Ce fichier existe pour qu'une session ouverte en local reprenne le travail sans
avoir à relire le dépôt entier. Il dit ce qu'est le site, comment il se
fabrique, ce que la dernière session a changé, et ce qui reste en suspens.

Depuis le 18.12.2026, les annonces vivent dans D1 et le worker fabrique les pages
(`templates/myproperties/rendu/`). La chaîne Python décrite plus bas, avec
`scripts/myproperties-local.sh` qui servait le site en local, est retirée du dépôt ;
ses commandes restent ici pour l'histoire, dans git avant la PR #251.

---

## 1. Ce qu'est le site

**Four Seasons Properties**, agence immobilière genevoise fictive : propriétés de
prestige à Genève, sur La Côte vaudoise et en Haute-Savoie. Le site vit dans
`templates/myproperties/`, pas à la racine — la racine, c'est Juarts, un autre produit.

- **Origine** : gabarit Webflow « Houz », scrapé puis coupé du CDN
  (`scripts/webflow-clone/`), dé-templatisé, francisé, rempli de vraies
  annonces genevoises.
- **Hébergement** : Cloudflare Pages, domaine visé `fourseasonsproperties.ch`.
  `templates/myproperties/_worker.js` tient **deux portes**, indépendantes l'une de
  l'autre :
  - **la préversion** — le site entier derrière un mot de passe unique,
    `MYPROPERTIES_ACCES` (valeur par défaut dans le worker : `MEGGA`). Seul
    l'habillage du gabarit reste libre — `/css/`, `/js/`, `/fonts/` et les
    images à identifiant Webflow —, sans quoi la page d'accès s'afficherait
    nue. Les photographies du site, elles, sont derrière la porte ;
  - **les biens off-market** — un mot de passe par bien, en variable
    d'environnement, comme avant.

  Aucune des deux n'ouvre ce que garde l'autre : montrer la préversion à un
  client ne lui ouvre aucun mandat confidentiel, et le prospect à qui l'on a
  communiqué le mot de passe d'un mandat n'a pas besoin de celui du site.
- **`.assetsignore`** exclut `templates/`, `scripts/`, `docs/` et `config/` du
  déploiement de juarts.com. Four Seasons Properties se déploie séparément, par
  `.github/workflows/deploy-myproperties.yml`.
- **Le dossier déployé n'est pas `templates/myproperties` tel quel.** Le workflow en
  fait une copie dans `_site` et en retire ce qui n'est pas le site : le
  design system, ses trois pages de styleguide, le Playwright qu'il vendorise,
  et le marqueur `.autonome` du miroir. 314 fichiers et 28 Mo de moins. Un
  garde-fou vérifie ensuite que rien de tout cela n'est revenu, et que les deux
  arbres ont le même nombre de pages.
- **78 pages, en deux langues** : accueil, à-propos, blog (20 articles), FAQ,
  contact, dépôt d'annonce, 33 fiches de biens, les pages de facettes, 3 fiches
  de courtiers. Le français à la racine, l'anglais dans `templates/myproperties/en` —
  soit 156 pages servies. Voir §3.

- **En ligne, plus aucune trace du gabarit d'origine** (Julien, 12.11.2026).
  Le dépôt garde la structure du gabarit, sur laquelle travaille la chaîne ;
  au déploiement, `scripts/myproperties-mise-en-ligne.py` la retire de la
  copie qui part (`_site`) : moteur (`js/runtime.js`, jQuery) remplacé par
  `js/myproperties-site.js` (galerie photo, demande d'information),
  attributs et états de départ des animations retirés, classes et
  identifiants renommés (`fs-…`), images et fontes à identifiant d'export
  renommées (images sous `images/charte/`), feuille sous `css/myproperties.css`.
  Il vérifie ensuite qu'il ne reste rien, ni aucune référence brisée, et
  arrête le déploiement sinon. Pour voir en local ce qui part :
  `python3 scripts/myproperties-mise-en-ligne.py <copie>` sur une copie.
- **Les demandes d'information** des fiches partaient chez l'hébergeur
  d'origine du gabarit ; elles arrivent désormais au site (`/api/demande`,
  `gestion/demandes.mjs`), d'un visiteur admis seulement, et sont rangées
  dans R2 sous `demandes/<jour>/…json`. Elles partent aussi au courtier du
  bien sur WhatsApp, par Alix, avec une réponse prête (voir §8).
- **Depuis le 12.11.2026, le site tient en une page** (demande de Grégory,
  maquette « concept A » choisie par Julien) : l'accueil est le **portefeuille**
  — tous les biens en cartes, filtres par destination et par vente ou location,
  le contact de Grégory en bas —, plus la fiche de chaque bien et les pages
  401/404. Un mandat confidentiel y a sa carte, verrouillée : sa commune seule,
  et un lien vers sa fiche, gardée par son mot de passe. Les autres pages
  (à-propos, blog, contact, FAQ, dépôt d'annonce, courtiers, facettes) sont
  **mises de côté, pas supprimées** : la chaîne les fabrique toujours, elles
  restent dans le dépôt, mais le workflow ne les déploie plus, le plan du site
  ne les annonce plus, et `myproperties-verifie.py` refuse qu'une page publiée y
  mène. La liste : `config/myproperties-pages-retirees.json` — en retirer une
  ligne la remet en ligne. Le portefeuille et l'habillage allégé des pages
  publiées (ni menu, ni colonnes de liens dans le pied de page) viennent de
  `scripts/myproperties-portefeuille.py`.
- **Depuis le 13.11.2026, ce portefeuille ne part plus** : en ligne, le site
  principal a la grille et la fiche du site Marbella, avec les biens suisses
  seulement. Voir §13.

## 2. Comment il se fabrique

La donnée est dans `config/`, le code dans `scripts/`, le site produit dans
`templates/myproperties/`.

| Fichier | Contenu |
|---|---|
| `config/myproperties-objets.json` | `courtiers` (3), `facettes` (16), `annonces` (181) |
| `config/myproperties-articles.json` | `auteur`, `presentation`, `articles` (20) |
| `config/myproperties-pages.json` | métadonnées des pages fixes |
| `config/myproperties-fiche-prototype.html` | modèle d'une fiche de bien |
| `config/myproperties-listing-prototype.html` | modèle d'une page de listing |
| `config/myproperties-article-prototype.html` | modèle d'un article |
| `config/myproperties-fiche-courtier-prototype.html` | modèle d'une fiche de courtier |
| `config/myproperties-chassis.json` | la table français → anglais du châssis |

Les prototypes sont hors du site servi exprès : ce sont des gabarits, pas des
pages.

### Les scripts, dans l'ordre

```
myproperties-annonces.py   les 33 fiches de biens + le bloc généré de _worker.js
myproperties-listings.py   accueil, rubriques, facettes, carrousels
myproperties-blog.py       le blog et ses 20 articles
myproperties-equipe.py     les 3 fiches de courtiers + les cartes de l'à-propos
```

Puis la **chaîne de correctifs**, rejouée par-dessus à chaque régénération, et
**dans cet ordre** :

```
myproperties-francais.py   myproperties-navigation.py   myproperties-liens.py   myproperties-canonical.py
myproperties-a11y.py       myproperties-analytics.py    myproperties-finitions.py   myproperties-logo.py
myproperties-login.py      myproperties-portefeuille.py
myproperties-langues.py    myproperties-anglais.py    myproperties-hebergement.py   ← les trois derniers
```

L'ordre exact était celui de `scripts/myproperties-reconstruire.sh` (retiré le 18.12.2026).

`myproperties-anglais.py` ferme presque la marche parce qu'il refait le miroir anglais à
partir de l'arbre français : tout ce qui le précède doit être en place.
`myproperties-hebergement.py` écrit ensuite `sitemap.xml` et `robots.txt`, qui décrivent
le résultat.

> **Le piège.** `myproperties-annonces.py` et `myproperties-listings.py` repartent des
> prototypes de `config/`, qui ne portent pas cette chaîne. Les rejouer sans
> rejouer la chaîne derrière **perd** la mesure d'audience, les correctifs
> d'accessibilité et les canonical. Pour une retouche ponctuelle, mieux vaut
> éditer les pages produites. `myproperties-equipe.py` fait exception : il est
> rejouable sans dérive (vérifié par empreinte).

### Les dossiers que la chaîne ne touche pas

Un dossier qui porte un marqueur `.design-sync` ou `.autonome` se construit
lui-même, et la chaîne passe son chemin. Deux sont dans ce cas : le design
system, qui a son propre outil, et `templates/myproperties/en`, que `myproperties-anglais.py`
refait entièrement. Passer la chaîne sur le second serait pire qu'inutile —
`myproperties-francais.py` retraduirait le miroir en français.

### Les feuilles de style

- `css/myproperties.<hash>.css` — générée par Webflow, **jamais modifiée** :
  elle est réécrite à chaque ré-export du gabarit.
- `css/myproperties-images.css` — écrite à la main, chargée après. Elle donne
  leur format aux visuels (`aspect-ratio` + `object-fit: cover`), sans quoi
  chaque photo impose le sien et la grille part en dents de scie. Son en-tête
  explique le raisonnement et pose un garde-fou sur le carrousel.
- `css/myproperties-focus.css` — anneaux de focus.

### Les identifiants `w-node-*`

Le CSS Webflow les cible pour le placement en grille (`#w-node-... { align-self:
start }`). **Il faut les conserver à l'identique** quand on recopie un bloc.
Ils sont dupliqués entre les items d'une même liste — c'est la norme du gabarit
(un identifiant revient 32 fois sur l'accueil), pas une erreur à corriger.

## 3. Le miroir anglais

Le site est bilingue depuis `templates/myproperties/en` : 78 pages, 3 Mo, **aucun asset
dupliqué**. Le français reste à la racine, et aucune de ses URL n'a bougé.

- **Le contenu anglais vit dans `config/`**, à côté du français. Chaque objet —
  annonce, article, facette, courtier, page fixe — porte une clé `en` qui
  reprend la forme de son original. Une différence de forme est une erreur de
  saisie, pas un cas à traiter : l'appariement s'arrête dessus.
- **Le châssis** — ce qui se répète : navigation, boutons, intitulés de
  formulaire, clés du tableau des détails, noms de mois — est dans
  `config/myproperties-chassis.json`.
- **Les assets ne sont pas recopiés.** Dans le miroir, les chemins d'images, de
  feuilles et de scripts sont absolus depuis la racine ; les liens entre pages
  restent relatifs, et c'est ce qui fait que l'arbre anglais se lie à lui-même
  sans qu'un seul `href` ait été réécrit.
- **Les slugs sont identiques** dans les deux arbres : `/property/x` ↔
  `/en/property/x`. L'appariement `hreflang` est donc un simple préfixe.
- **La passerelle protège les deux langues.** `_worker.js` retire le préfixe de
  langue avant d'apparier un bien : `/en/property/…-off-market` demande le même
  mot de passe que sa version française, et dépose le même cookie.

### Les commandes

Retirées le 18.12.2026 avec la chaîne Python :

```bash
python3 scripts/myproperties-anglais.py              # refaisait le miroir
python3 scripts/myproperties-anglais.py --audit      # ce que le châssis ne couvrait pas
python3 scripts/myproperties-anglais.py --contenu    # ce qui, à l'écran, n'avait pas de traduction
```

Les deux modes de contrôle ne renvoient rien aujourd'hui. Une chaîne française
qui reparaîtrait à l'écran sans traduction y serait signalée.

### Avant de mettre en ligne

```bash
npm test                                  # la passerelle, 70 cas
npm run test:parite                       # le rendu de D1 contre la référence figée
```

`myproperties-verifie.py` relit ce que la chaîne fabrique : jumelage des pages, liens
morts, images manquantes, balises équilibrées, attribut `lang`, `canonical`
propre à chaque page, réciprocité des `hreflang`, bascule qui mène à la jumelle,
clés de formulaire identiques d'une langue à l'autre, et — le plus important —
qu'aucune page ne republie l'adresse d'un mandat confidentiel. Un site bilingue
se dégrade en silence : la page s'affiche, tout va bien, sauf qu'elle annonce la
version française comme sa propre référence.

`npm test` couvre les deux portes — la préversion et les mandats off-market —
dans les deux langues, et ce qu'elles ne s'ouvrent pas l'une l'autre.

### La mesure d'audience

La balise GA4 envoie `langue_site`, lu sur l'attribut `lang` de `<html>` plutôt
qu'écrit en dur par page. La dimension « Language » que GA4 collecte tout seul
est celle du navigateur, pas celle de la page : sans ce paramètre, un Genevois
anglophone lisant la version française compte comme anglophone, et les deux
versions se confondent.

**À faire une fois côté GA4** : déclarer `langue_site` comme dimension
personnalisée (Admin › Définitions personnalisées). Les données partent déjà ;
la déclaration les rend seulement lisibles dans les rapports.

### Ce qui ne se traduit pas, et ce n'est pas un oubli

Les clés d'envoi des formulaires (`name`, `data-name`, `id`, `for`), les valeurs
des listes déroulantes, et les identifiants qui apparient un onglet à son volet.
Les deux langues doivent poster les mêmes clés, sans quoi un même formulaire
remplirait deux colonnes selon la langue du visiteur.

## 4. L'équipe

Trois courtiers, définis dans `config/myproperties-objets.json` → `courtiers`. Chaque
annonce nomme le sien via sa clé `courtier` ; l'attribution se fait par commune.

| Courtier | Fonction | Communes | Biens | Adresse |
|---|---|---|---|---|
| Grégory Lyonnet | Fondateur | Cologny, Vandœuvres, Corsier, Marbella, Dubaï | 163 | `gl@fourseasonsgroup.ch` |
| Camille Mermoud | Courtière associée | Genève, Conches | 14 | `camille@fourseasonsproperties.ch` |
| Léa Frossard | Courtière | Troinex, Satigny, Perroy, Chamonix | 4 | `lea@fourseasonsproperties.ch` |

Ce sont des identités fictives, assumées comme telles : le site est une vitrine
de démonstration. `myproperties-equipe.py` s'arrête si une commune se retrouve sans
courtier, ou si une commune est attribuée deux fois — la répartition ne peut
pas se trouer en silence.

Seul Grégory signe le blog (`config/myproperties-articles.json` → `auteur`). La bande
« Articles de » disparaît donc des fiches de Camille et Léa.

**Portraits** : `templates/myproperties/images/equipe-<slug>.png`, carrés. Les trois
fichiers en place sont encore les portraits du gabarit d'origine, à remplacer
(voir §6). Chaque fichier sert deux fois — la carte de l'à-propos et la fiche
du courtier — donc écraser le fichier suffit, aucun HTML à toucher.

## 5. Ce que la dernière session a changé

Branche `claude/my-properties-bilingue`, sept commits, **non mergée dans `main`
au moment où ce fichier est écrit**. Le site est passé bilingue, en quatre
temps — plus deux correctifs trouvés en chemin.

1. **`ce262794` — la page de contact écrite.** Elle n'était pas à nettoyer :
   `myproperties-pages.py` remplissait quatre pages fixes, contact était la cinquième
   et n'avait jamais été faite. Titre anglais, chapô en faux latin, numéro
   californien, bouton de messagerie instantanée pointant sur `#`, trois
   bureaux à San Francisco, Los Angeles et San Diego, quatre questions
   fréquentes sans réponse. Trois autres restes du gabarit sont partis avec :
   « Related articles » au pied des vingt articles, « Go to home page », et le
   héros de la 404. Et `myproperties-local.sh` installait `fonttools` sans brotli —
   `myproperties-logo.py` s'arrêtait sur un `ImportError`.
2. **`25f2c17e` — le châssis anglais.** 228 correspondances dans
   `config/myproperties-chassis.json`, et `scripts/myproperties-anglais.py`, qui reprend les
   garde-fous de `myproperties-francais.py`.
3. **`64ce6217` — le chapô des facettes.** Cinq pages servaient une phrase
   cassée : « présente quinze biens toutes les villas », « présente 31 biens
   biens à vendre ». `resume()` réutilisait l'amorce du titre, qui ne se
   transpose pas dans une phrase. Les cinq pages ont été **retouchées**, pas
   régénérées.
4. **`b7defaf1` — le contenu en anglais.** 2 034 correspondances : 33 annonces,
   20 articles, 14 facettes, 3 courtiers, cinq pages fixes. Trois familles de
   chaînes n'existaient dans aucun fichier — le titre composé d'une fiche, les
   lignes du tableau de détails, le chapô calculé d'une facette :
   `paires_generees()` les recompose.
5. **`d52954e1` — la chaîne s'arrête devant les dossiers autonomes.** Le
   garde-fou existait, la moitié de la chaîne l'ignorait. Il devient une paire
   de marqueurs, `.design-sync` ou `.autonome`.
6. **`d6557ca2` — le miroir, et la passerelle.** 78 pages produites, canonical
   refait, assets absolutisés. Et `_worker.js` étendu : sans quoi
   `/en/property/…-off-market` aurait été publié en accès libre.
7. **`aba31a18` — la bascule de langue et les `hreflang`.** `scripts/myproperties-langues.py`
   pose le sélecteur et les trois liens alternate sur l'arbre français ;
   `myproperties-anglais.py` retourne la bascule côté miroir, avec la même fonction.

8. **Les fichiers d'hébergement, et une fuite fermée.** `sitemap.xml`
   (150 URL, chacune annonçant ses deux versions) et `robots.txt`, écrits par
   `scripts/myproperties-hebergement.py`. Aucun `_redirects` : Pages redirige déjà
   `/about.html` sur `/about` et `/en` sur `/en/`.

   Au passage, un vrai défaut. `myproperties-equipe.py` ne filtrait pas les mandats
   `prive` : la fiche publique de Grégory publiait **l'adresse exacte** du bien
   off-market, sa surface et sa photographie de carte — laquelle, protégée par
   `_worker.js`, ne s'affichait même pas. Une adresse lisible sous une image
   cassée. Le filtre est aligné sur celui de `myproperties-listings.py`.

9. **Les vérifications.** `scripts/myproperties-verifie.py`, quatorze contrôles sur les
   156 pages ; les cas bilingues ajoutés à `tests/myproperties-worker.test.mjs`, qui en
   compte quarante ; et la dimension `langue_site` dans la balise GA4.

État à la fin de la session : la chaîne entière est idempotente — rejouée dans
l'ordre, elle ne modifie plus un octet —, `npm test` passe ses quarante cas,
`myproperties-verifie.py` ses quatorze contrôles, et les deux audits de traduction ne
renvoient rien.

## 6. Ce qui reste à faire

- [ ] **Les trois portraits.** Générer avec les prompts du §7 et écraser
      `templates/myproperties/images/equipe-gregory-lyonnet.png`,
      `equipe-camille-mermoud.png`, `equipe-lea-frossard.png`. Le premier a
      déjà été généré hors dépôt — il faut le déposer.
- [ ] **Les deux alias e-mail.** `camille@` et `lea@
      fourseasonsproperties.ch` sont publiés sur le site mais n'existent pas encore
      côté messagerie. Sans eux, les demandes partent dans le vide.
- [ ] **Épingler `fontTools`.** `myproperties-logo.py` tourne de nouveau, mais
      régénère le logo avec un crénage différent du SVG commité — 173,58 contre
      173,04 de large. Le fichier a été rétabli ; il faudrait figer la version
      qui a produit l'original.
- [x] **Changer le mot de passe de la préversion.** Fait le 11.11.2026 :
      `MYPROPERTIES_ACCES` est posé en secret sur `myproperties-preview`
      (`npx wrangler pages secret put MYPROPERTIES_ACCES --project-name
      myproperties-preview`). **Une variable ne prend effet qu'au déploiement
      suivant** : il faut redéployer après l'avoir changée. `MEGGA`, écrit dans
      `_worker.js`, ne sert plus que si la variable disparaît.
- [ ] **Savoir que la préversion déréférence le site.** Toutes les pages
      répondent 401 tant que la porte est fermée : les moteurs vont
      progressivement sortir de leur index les URL déjà connues, et le
      `sitemap.xml` est lui aussi derrière la porte. Rouvrir se fait en
      retirant les trois lignes de la porte du site dans `_worker.js` — les
      mots de passe par bien, eux, restent.
- [ ] **Configurer le mot de passe du mandat off-market.** En production, la
      fiche répond 503 et non 401 : la variable `MYPROPERTIES_OFFMARKET_CAPITE`
      n'est pas définie. Le bien est donc fermé — c'est le bon comportement par
      défaut — mais fermé à tout le monde, y compris au prospect à qui le mot de
      passe a été communiqué. Cloudflare → Pages → `myproperties-preview` →
      Settings → Environment variables → Production, en cochant « Encrypt ».
- [ ] **Régler `ACCES_SECRET` avant la mise en ligne des accès nominatifs
      (§17).** Un secret d'au moins 32 caractères, le même sur les trois
      projets Pages (`myproperties-preview`, `fsp-marbella`, `fsp-dubai`) :
      `npx wrangler pages secret put ACCES_SECRET --project-name <projet>`,
      puis redéployer. Sans lui, aucun identifiant n'est demandé ni n'ouvre, et
      le mot de passe commun ouvre comme avant, sauf sur un site où Greg l'a
      coupé : celui-là reste fermé, et la page Accès de la gestion le dit en
      tête. Le changer plus tard ferme toutes les sessions et rend les accès
      créés inutilisables : il faut les recréer. Il scelle aussi les cookies
      des mots de passe (`mp_acces`, `mp_porte`, `mp_offmarket_*`, `mp_bien_*`,
      `sceau` de `_worker.js`, 23.12.2026) : le changer les ferme, chacun
      ressaisit son mot de passe.
- [x] **Lier la base D1 `fsp-acces-compteurs` aux trois projets Pages sous
      `COMPTEURS` (Julien, 17.12.2026 : une base à part).** Liée sur les trois
      projets, lu sur Cloudflare le 23.12.2026.
      Les compteurs des accès nominatifs (§17) et des autres essais de mot de
      passe (`gestion/essais.mjs`) n'ont pas leur place dans R2,
      qui n'accepte qu'une écriture par seconde sur un même objet. Une seule
      base, la même sur `myproperties-preview`, `fsp-marbella` et `fsp-dubai` :
      `node scripts/nouveau-client.mjs fourseasons --bascule` la crée, y
      applique ses tables (`TABLES` de `gestion/compteurs.mjs`) et la lie aux
      trois projets en Production (tâche 16, étape 1), puis redéployer. Les
      tables se créent aussi seules à la première requête. Sans elle, les compteurs restent en
      mémoire, propres à chaque isolat du Worker : la porte reste ouverte au
      bon mot de passe, mais un essai à la chaîne réparti sur plusieurs isolats
      est moins bien compté, et les entrées de chacun retournent dans R2
      (`acces/personnes-connexions.json`), au mieux.
- [ ] **Essayer `If-None-Match: *` de R2 sur un bucket de test, jamais sur
      `PHOTOS`.** La première écriture des objets des accès (et des fiches,
      `coffre.mjs`) compte sur
      `onlyIf: new Headers({ "If-None-Match": "*" })` (« seulement s'il
      n'existe pas »), que les tests simulent sans l'avoir vu sur le vrai R2.
      Un essai court : `npx wrangler r2 bucket create fsp-essai-onlyif`, un
      Worker d'une vingtaine de lignes lié à ce bucket qui fait deux
      `put("x", "a", { onlyIf: new Headers({ "If-None-Match": "*" }) })` de
      suite et rend leurs résultats,
      lancé par `npx wrangler dev --remote`. Attendu : un objet la première
      fois, `null` la seconde. Puis `npx wrangler r2 bucket delete
      fsp-essai-onlyif`. Rien en production.
- [ ] **Proposer à Julien une règle de limite de débit (WAF) sur
      `POST /__acces`** des trois domaines, en plus des compteurs des essais :
      par exemple 20 requêtes par minute et par adresse IP, blocage 10
      minutes. Rien n'est configuré.
- [ ] **Déclarer `langue_site`** comme dimension personnalisée dans GA4
      (Admin › Définitions personnalisées). Les données partent déjà.
- [ ] **Savoir que le `robots.txt` servi n'est pas celui du dépôt.** Cloudflare
      le préfixe d'une politique gérée pour les robots d'IA — `Content-Signal`,
      puis un `Disallow: /` pour ClaudeBot, GPTBot, CCBot et consorts. Nos
      directives suivent, intactes. C'est un réglage de zone.

## 9. Les biens de Marbella

119 annonces `marbella-*`, reprises le 11.11.2026 du portail agents de
l'agence partenaire (movingmarbella.com, Homerun Brokers). Le texte anglais
est celui de l'agence, tel quel ; le français en est une traduction fidèle.
Toutes sous la facette `property-location/marbella` et suivies par Grégory.

- **Photos** : toutes celles du portail, en 1920 px (1,5 Go), plus les plans
  en fin de galerie. Légendes neutres « <titre>, photo n sur N ».
  **Elles ne sont pas dans le dépôt** : elles vivent dans le bucket R2
  `fourseasonsproperties-photos`, lié au projet Pages sous le nom `PHOTOS`.
  `_worker.js` (`fichier()`) les sert sous `/images/<fichier>`, derrière la
  porte de la préversion, quand le fichier manque au déploiement.
  `config/myproperties-photos-r2.txt` en tient la liste — `verifie.py` la lit
  — et `.gitignore` écarte `images/marbella-*`. En local, sans copie de ces
  fichiers, les fiches de Marbella s'affichent sans photos.
- **Locations saisonnières** : loyers au jour ou à la semaine
  (« EUR 360.-/jour »). `formaterPrix` garde la période d'un loyer quand la
  gestion en change le montant.
- **Non reprises** : les biens vendus, les deux programmes neufs de Malaga, et
  sept fiches protégées par mot de passe sur le portail.
- `myproperties-verifie.py` déduit désormais de `config/` le nombre de pages
  attendu (31 pages fixes + une par annonce photographiée + une par facette).

## 10. Les biens de Dubaï

29 annonces `dubai-*`, reprises le 11.11.2026 de l'API publique du site de
LMJ Capital (lmjcapitals.com) : les biens disponibles, pas les 40 programmes
neufs. Texte anglais de l'agence tel quel (mentions de LMJ Capital
comprises), français traduit. Facette `property-location/dubai`, Grégory.
Prix en AED ; loyers affichés à l'année (« /an »), usage à Dubaï confirmé par
Julien — la source ne donne pas la période. Surfaces converties de pieds
carrés en m², la valeur d'origine entre parenthèses. Photos dans R2 comme
celles de Marbella (`images/dubai-*`), à la résolution que la source publie
(800 à 1 280 px). La gestion accepte l'AED et la période « an ».

## 11. Le site Marbella (fspmarbella.com)

Décision du 13.11.2026 (Julien et Grégory) : les biens de Marbella ont leur
propre site, public, sur fspmarbella.com (domaine pas encore acheté). Accueil :
la grille « 5 Grille », une carte encadrée par bien (photo, nom, lieu, prix,
chambres, salles de bain, m² habitables, m² de terrain), sans Login. Les
fiches ont leur propre design (maquette « Fiche Villa Olie », 13.11.2026) :
grande photo, nom, lieu, repères, description, prix, galerie et visionneuse,
vidéo, plans par étage, récapitulatif, carte du quartier.

- **Rien dans `templates/` n'est dupliqué.** Au déploiement,
  `scripts/myproperties-site-marbella.py` réduit une copie du site à
  Marbella : fiches de Marbella seules (les « autres biens » suisses en bas de
  fiche s'en vont), accueil refait en grille (`css/myproperties-marbella.css`),
  Login et pages de la gestion retirés, adresses passées au nouveau domaine.
- **Les fiches** : `scripts/myproperties_marbella_fiche.py` (balisage, appelé par
  le script ci-dessus), `css/myproperties-marbella-fiche.css`,
  `js/myproperties-marbella.js`. Tout vient de `config/` ; ce qui manque à un
  bien ne s'affiche pas. Les plans sont les photos `*-plan-*` ; la vidéo, la
  première de `videos` déposée dans R2. Pas de formulaire de demande.
- **La carte** : `clients/fourseasons/quartiers-marbella.json`, un point par
  quartier (Nominatim, puis corrigé à la main), « quartier » ou « zone ». La
  fiche montre un cercle sur une carte OpenStreetMap, jamais une adresse.
- **`_worker.js` a deux réglages**, `SITE_PUBLIC` (false) et
  `GESTION_ACTIVE` (true) : le dépôt garde le site principal fermé ; le script
  les inverse sur la copie Marbella. Les mandats confidentiels gardent leur
  mot de passe sur les deux sites.
- **Déploiement** : `.github/workflows/deploy-marbella.yml`, projet Pages
  `fsp-marbella`. Depuis le 13.11.2026, il part de lui-même à la fin de chaque
  déploiement réussi du site principal (donc après chaque geste d'Alix ou de
  la gestion), ou à la main ; le rattachement du domaine reste à la main. Avant le premier lancement : lier
  le bucket R2 des photos sous `PHOTOS`, et pour les demandes WhatsApp les
  mêmes liaisons qu'en principal (`ALIX`, `GESTION_ALIX_CLE`).

- **L'aperçu des liens** (Greg, 19.11.2026) : chaque site a sa propre image de partage (1200 x 630,
  `templates/myproperties/images/apercu-{marbella,dubai,geneve}.jpg`, copiée sous `images/charte/apercu.jpg`,
  servie avant le mot de passe), posée par `apercu()` de `myproperties-site-marbella.py` sur les accueils et les pages
  du mot de passe. Avant, le château de Choully sortait pour Marbella et Dubaï. Marbella : la Villa Sienna ; Dubaï :
  la photo de la tour et de Burj Khalifa ; Genève : la piscine à débordement de Perroy sur le lac (Julien, 20.11.2026). WhatsApp garde les aperçus en
  mémoire : le suffixe `?v=` suit l'image, mais un lien déjà envoyé garde l'ancien aperçu.
- **L'écran de bienvenue** (Julien, 13.11.2026) : sur l'accueil, la vidéo de
  la Villa Sienna en plein écran, « Four Seasons Properties » (40 px), « Where
  Elegance Meets Luxury Real Estate » (15 px) et un bouton « Enter », en
  anglais pour les deux langues (Greg, 15.11.2026 : les mêmes deux lignes que
  la page du mot de passe des trois sites, `ACCES.TITRE` et `ACCES.PHRASE`). Une fois
  par visite (sessionStorage) ; sans JavaScript, l'accueil s'affiche
  directement. Le bouton « Enter » est un filet blanc, rempli du bleu du site
  au survol (Greg, 14.11.2026 : plus de rectangle blanc).
- **Les mêmes tailles, ouvert ou fermé** (Greg, vocaux du 17.11.2026) : sur
  l'écran de bienvenue comme sur la page du mot de passe, le logo de la ville
  à 351 px (toute la largeur sur téléphone), à 28 px du haut ; FR EN, la
  devise et la déconnexion n'y prennent plus de place. La phrase : 28 à 36 px
  selon la largeur, 30 px sur téléphone (40 était trop grand). Le bouton
  « Enter » n'est plus sélectionné d'office (un trait bleu l'entourait) ; au
  clavier seulement (Tab), un filet blanc.
- **La porte de fspmarbella.com** (Greg, 14.11.2026) : public d'ordinaire,
  Greg le ferme sous mot de passe et le rouvre lui-même, dans la gestion
  (Réglages, « Site Marbella » : Ouvert ou Mot de passe) ou par Alix
  (`porte_marbella` : fermer, ouvrir, changer, après un oui ; même chose pour
  Dubaï, §12). La gestion
  range le mot de passe chiffré avec les autres (`portes.marbella`) et écrit
  pour le site `acces/porte-marbella.json` dans R2 : l'état et l'empreinte
  SHA-256, jamais le mot de passe, car le projet fsp-marbella n'a pas
  `GESTION_SECRET`. Le worker de la copie Marbella (`PORTE_SITE`,
  `LIBRES_PORTE`, posés par le script) sert alors la page du mot de passe du
  .ch sur la vidéo de bienvenue, avec son titre et sa phrase ; cookie
  `mp_porte`. Fermer sans mot de passe neuf reprend le dernier.
- **L'accueil des trois sites** (Greg, 14.11.2026) : FR EN en haut à droite,
  le prix avant le menu « Trier » ; un bien sans prix de vente comparable sort
  de la grille dès qu'un montant est appliqué (`scripts/myproperties_tri.py`,
  `js/myproperties-grille.js`).
- **Le prix, sur le modèle de RealAdvisor** (Greg, 15.11.2026 ; même échelle,
  design du site) : un bouton « Prix » ouvre Min et Max ; un clic dans l'un
  ouvre sa liste, « Pas de min » ou « No min » puis 50'000 à 1.0m par
  50'000, 1.1m à 2.5m par 100'000, 2.75m à 5.0m par 250'000, 5.5m à 10m par
  500'000, puis 12.5m, 15m, 17.5m, 20m, 25m, 30m, 40m, 50m, 75m, 100m (les
  biens vont jusqu'à 75m au .ch). On peut aussi taper « 1250000 », « 1.25m »
  ou « 1.25 ». « Effacer » et « Appliquer » ; le bouton montre ensuite la
  fourchette (« CHF 1.0m - 2.5m »). Devise du site : CHF au .ch, EUR à
  Marbella, AED à Dubaï (`DESTINATIONS[…]["devise"]`) ; la même échelle sert
  les trois, les biens de Dubaï allant de 1.4m à 6.7m AED. Le choix reste le
  temps de la visite.
- **La barre reste en haut** (Greg, 15.11.2026) : la barre bleue (logo, FR EN)
  et, dessous, la bande blanche du prix et du tri forment un bloc collant
  (`.mb-haut`), sur ordinateur et téléphone. Le logo y passe de 30 à 38 px de
  haut (351 px de large), moins sur un téléphone étroit, où il laisse la place
  de FR EN.
- **Tout, À vendre, À louer** (Greg, 26.11.2026 ; All, For sale, For rent) :
  trois mots à droite de la recherche, sur la grille des trois sites, si le
  site a des biens des deux sortes. Ils se combinent avec la recherche, Type et
  Trier ; sous « À louer », le bouton « Prix » s'efface (un loyer par jour,
  semaine, mois ou année ne se compare pas à un prix de vente), Prix croissant
  et décroissant trient les loyers ramenés au mois (`data-loyer` : jour x 30,
  semaine x 52 / 12, an / 12), et Type ne propose que les familles qui ont une
  location (sinon il revient à « Tous les types »). Jusqu'à 1120 px, la bande
  passe sur deux lignes ; les menus ne se coupent jamais. Sur un téléphone
  couché, seule la barre bleue reste en haut. De l'air, rien de collé (Julien,
  26.11.2026) : jamais moins de 16 px entre le choix et la recherche ou les
  menus, à toutes les largeurs (`scripts/myproperties_tri.py`,
  `js/myproperties-grille.js`).
- **L'iPhone couché** (Greg, vocal du 06.12.2026) : deux cartes côte à côte,
  chacune entière sous la barre, et la barre bleue à 54 à 59 px au lieu de 80,
  sur la grille comme sur les fiches (voulu). Vaut pour tout écran tactile
  couché de 500 px de haut au plus et de 560 px de large au moins, Android
  compris (`pointer: coarse`) : ordinateur, même en fenêtre basse, iPad et
  téléphone debout, même quand le clavier rétrécit l'écran, ne changent pas ;
  l'écran de bienvenue garde son logo. Une rangée prend au moins la hauteur de
  l'écran moins 96 px ; ses deux cartes sont en sous-grille : les photos ont la
  même hauteur, ce que le plus long des deux textes laisse (56 px au moins), et
  les titres partent à la même hauteur. Le prix reste toujours à droite du
  quartier, sur la même ligne, à toutes les tailles (Julien, 15.11.2026, et « Il
  faut le garder à droite, il faut pas que ça casse. », 06.12.2026) ; le
  quartier se replie sur autant de lignes qu'il lui faut dans sa colonne, jamais
  coupé. Sur l'iPhone SE de 2016 (568 x 320), un peu moins d'air sur les côtés
  de la carte, le quartier en 11 px et le prix en 11,5 px pour que le mot le
  plus long tienne à gauche du prix. S'il manque encore de la place, la carte
  grandit plutôt que de couper son texte. Toutes les vraies annonces des trois
  sites tiennent entières, en français et en anglais, en devise du site comme en
  francs, jusqu'à 667 x 325 et 728 x 325 (barre de Safari affichée).
  Exceptions : l'iPhone SE de première génération (568 x 320), où des cartes de
  Marbella et de Dubaï dépassent, et un titre plus long que les plus longs
  d'aujourd'hui (95 caractères) : à 140, le maximum de la gestion, la carte
  dépasse de 1 à 14 px sur les écrans de 325 px de haut. Le mot de passe d'un
  bien verrouillé se pose au bas de la photo, garde 44 px au champ et au bouton,
  et la photo grandit de toute sa hauteur et de celle de son erreur : le texte
  est poussé, jamais couvert. Sans sous-grille (Safari avant iOS 16), les photos
  d'une rangée peuvent différer, le reste tient ; le test le vérifie en retirant
  la sous-grille. Avant iOS 15.4, sans `:has()`, l'écart du cadenas sur une
  carte sans chiffres manque, et sans `svh` la hauteur repasse à `100vh`, plus
  haute que l'écran quand les barres de Safari sont affichées : les deux cartes
  n'y sont plus entières. « Revenir en haut » passe à gauche : chaque rangée
  ayant la hauteur de l'écran, il couvrait à droite le cadenas de la carte de
  droite. Fin de `css/myproperties-marbella.css`.
  `tests/sites-navigateur.test.mjs` le vérifie sur les vraies annonces, mais ne
  tourne pas en CI : le relancer à la main avant de fusionner
  (`npm run test:navigateur`).
- **Les photos protégées** (Greg, 26.11.2026) : sur la grille, les fiches, la
  galerie et la visionneuse, une image n'a plus de menu au clic droit ni à
  l'appui long (iPhone, Android) et ne se glisse plus (`js/myproperties-photos.js`
  et la règle `img` de `css/myproperties-marbella.css`). Rien ne change à l'œil ;
  une capture d'écran ne se bloque pas depuis une page.

## 12. Le site Dubaï (fspdubai.com)

Même mécanique que le site Marbella (§11), décidée le 13.11.2026 :
`scripts/myproperties-site-marbella.py --destination dubai`, workflow manuel
`.github/workflows/deploy-dubai.yml`, projet Pages `fsp-dubai` (liaison R2
`PHOTOS`). Domaine visé : fspdubai.com, acheté par Grégory.

- Mêmes grille et fiche. Sur la carte de l'accueil, les parkings remplacent le
  terrain ; le récapitulatif de la fiche ajoute ameublement, livraison et
  promoteur ; un titre long passe en plus petit.
- L'accroche n'est pas reprise dans le récapitulatif : elle nomme l'agence
  partenaire (LMJ Capital). La description, texte du client, la nomme aussi.
- Pas d'adresse : la carte montre l'immeuble ou la communauté
  (`clients/fourseasons/quartiers-dubai.json`). The Acres n'a pas de carte.
- Plans : 7 biens. Un plan est `<bien>-plan-<n>.jpg` ; un bien dont le nom
  contient « plan » garde ses photos.
- **La porte de fspdubai.com** (Greg, 15.11.2026) : la même que celle de
  Marbella (§11). Public d'ordinaire ; Greg le ferme et le rouvre dans la
  gestion (Réglages, « Site Dubaï » : Ouvert ou Mot de passe, avant « Site
  Marbella ») ou par Alix (`porte_dubai` : fermer, ouvrir, changer, après un
  oui, confirmé par `confirmer_action` slug « dubai »). Mot de passe chiffré
  dans `portes.dubai`, état et empreinte dans `acces/porte-dubai.json` (R2) ;
  le worker de la copie Dubaï a `PORTE_SITE = "dubai"`. La page du mot de
  passe est celle des deux autres sites, sur la vidéo de bienvenue de Dubaï
  (`dubai-bienvenue-1080/720.mp4` et son affiche, dans R2, seuls fichiers servis
  avant le mot de passe). Cette vidéo montre l'intérieur de l'Alba Residence
  (Marbella), recoupée de sa terrasse (Julien, 19.11.2026 : Greg avait demandé
  une vidéo ; une vidéo de Marbella, à l'intérieur, faute d'un film de Dubaï).
  Repli sans vidéo : `fond_porte`, une photo de Burj Khalifa
  (`dubai-op-price-burj-khalifa-view-elegant-2br-01.jpg`), dans
  `scripts/myproperties-site-marbella.py`. Le projet fsp-dubai doit avoir la
  liaison R2 `PHOTOS` (le même bucket que le .ch) pour lire la porte.
- **L'écran de bienvenue de Dubaï** (Greg, 17.11.2026) : celui de Marbella,
  avec « Where Dubai’s Grandeur Meets Luxury Real Estate ». Pas encore de
  vidéo de Dubaï : la photo de la porte en attendant (`bienvenue.photo`).
  Pour une vidéo, la déposer dans R2 en 1080 et 720 (`videos/`) et remplacer
  `photo` par `video`, `video_mobile` et `affiche`, comme Marbella.

## 14. Alix et les trois sites

Depuis le 13.11.2026 (Julien : « elle doit gérer les trois sites de A à Z ») :

- **Une seule gestion** (`/api/gestion` du .ch) pour les trois sites. Un bien
  va sur le site de sa commune ; son slug commence par elle (`marbella-…`,
  `dubai-…`).
- **Les trois sites se mettent à jour** après chaque changement : au commit
  de la donnée, le workflow du .ch régénère les pages, puis publie le .ch,
  Marbella et Dubaï en même temps, au même commit (`workflow_call`).
- **Les liens d'Alix** (carrousel, message à transférer, vidéo) et le nom du
  site sur la fiche PDF suivent le site du bien : `alix/src/gestion.js`
  (`siteDuBien`, `lienFiche`), réglages `SITE_MARBELLA` et `SITE_DUBAI` dans
  `alix/wrangler.jsonc`. **Les domaines achetés, y mettre fspmarbella.com et
  fspdubai.com, puis redéployer Alix.**
- **Le quartier** : obligatoire pour une annonce de Marbella ou de Dubaï créée
  par Alix, enregistré par la gestion comme détail « Quartier ». Sans lui, le
  site montre la commune, jamais l'adresse.

## 15. Les visiteurs d'Alix

Depuis le 13.11.2026 (Julien : « la rendre beaucoup plus intelligente, beaucoup
plus brillante » ; « une discussion quasi en temps réel avec Greg ») : sur le
numéro dédié, toute personne qui n'est ni Greg, ni Julien, ni un partenaire
n'est plus refusée. Elle a sa propre conversation (`alix/src/visiteurs/`,
liaison `CONVERSATIONS_VISITEURS`, classe `ConversationVisiteur`), avec trois
outils seulement :

- `chercher_biens` : les biens de Marbella et de Dubaï avec leur prix et le
  lien de leur fiche publique ; ceux de Suisse en une ligne, sans prix ni lien ;
  un off-market, sans détail ;
- `transmettre_contact` : la fiche du contact sur le WhatsApp de Greg, avec un
  lien wa.me pour lui écrire ;
- `demander_a_greg` : une question qu'Alix ne peut pas trancher, posée à Greg
  avec un identifiant ; Greg répond en mots, son Alix appelle
  `repondre_visiteur`, et la réponse part au visiteur.

**L'accueil** (Greg, 15.11.2026) : au premier message, le code envoie lui-même
le texte de Greg, mot pour mot, en trois paragraphes, en anglais ou en français
quand la langue est sûre (`langueAccueil`), avec le prénom du profil seulement
s'il est valide ; le modèle ne le recopie plus. Dans une autre langue, Greg n'a
pas de texte : le modèle le traduit fidèlement, pour répondre dans la langue de
la personne. À une simple salutation, l'accueil part seul, sans modèle ; à une
vraie demande, l'accueil puis la réponse du modèle, sans ce qui redit l'accueil
(`apresAccueil`). Il finit par « Are you looking to buy, rent
or sell? » / « Souhaitez-vous acheter, louer ou vendre un bien ? ». Les textes
sont dans `alix/src/visiteurs/accueil.js` (`ACCUEIL_EN`, `ACCUEIL_FR`). Rien ne
le complète en doublon : à une simple salutation, l'accueil seul ; à une vraie
demande, l'accueil puis la réponse ; un paragraphe ajouté qui redit la
salutation, la mise en relation ou la question est retiré par le code
(`sansDoublonAccueil`), après un « Good morning! I can also put you in touch
with Greg… » ajouté derrière l'accueil. La zone dit désormais Genève, Dubaï,
Marbella, puis les Alpes suisses et françaises.

**Le prénom** (Greg, 15.11.2026 : « elle ne l'a pas appelé par son prénom »).
Le webhook de Meta donne le nom du profil WhatsApp (`contacts[].profile.name`) :
`meta.js` le lit (`profil`), la conversation du visiteur le garde, et le
Contexte n'en donne que le prénom, s'il ressemble à un vrai prénom
(`prenomDuProfil` : des lettres seulement, quatre mots au plus, ni émoji, ni
chiffre, ni entreprise, ni titre, ni surnom courant, ni initiale). Sinon, aucun
nom, et le texte du profil n'entre pas dans le Contexte. Le prénom que la
personne donne prime. Dans l'accueil, c'est la seule retouche permise
(« Hello Marc, I'm Alix… »). Les partenaires ne sont pas concernés : Greg les
inscrit avec leur nom.

Hors des 24 heures de Greg : le modèle `fsp_demande_information`, et le tout
part à son prochain message. Garde-fous : 25 messages, 3 fiches et 4 questions
par jour et par visiteur ; aucun outil de Greg dans cette conversation.
Sur le numéro partagé (aujourd'hui), rien ne change : les inconnus restent au
support MEGGA.

### Les numéros bloqués

Depuis le 14.11.2026 (Julien : « si Alix parle avec un pote et que je ne veux
plus qu'il s'en serve ») : Greg ou Julien dit à Alix « bloque le +41… »
(`bloquer_numero`, `debloquer_numero`, `lister_bloques`, `alix/src/bloques.js`).
Le numéro entre dans la table `bloques` du registre : `entree.js` ne le lit ni
ne lui répond plus, partenaire ou visiteur, et un partenaire est retiré en même
temps. Alix le bloque aussi chez Meta (`block_users`) quand Meta le permet, c'est
à dire pour un numéro qui a écrit dans les dernières 24 heures ; sinon la liste
suffit. Greg et Julien ne se bloquent pas. Le blocage n'attend aucune
confirmation, mais se défait de la même façon.

## 13. Le site suisse (fourseasonsproperties.ch)

Décision de Julien du 13.11.2026 : le site principal prend la mise en forme
du site Marbella (§11), sur son domaine, derrière son mot de passe.

- **Au déploiement**, `deploy-myproperties.yml` lance
  `scripts/myproperties-site-marbella.py --destination suisse` sur la copie
  `_site`, avant `myproperties-mise-en-ligne.py`. Le dépôt garde le
  portefeuille ; seule la copie qui part change.
- **Les biens** : ceux dont `localite_slug` n'est ni `marbella` ni `dubai`
  (Chamonix compris). Marbella et Dubaï ne sont plus sur le .ch.
- **Le lieu** d'un bien est sa commune (`localite`), jamais une rue. Pas de
  carte en bas de la fiche (Julien, 13.11.2026 : elle ne sert à rien).
- **La porte reste** : `SITE_PUBLIC` et `GESTION_ACTIVE` ne sont pas touchés.
  Un bien verrouillé (mandat confidentiel) n'a plus de carte dans la grille
  (Greg, 14.11.2026) ; sa fiche, au nouveau design, reste gardée par son mot
  de passe.
- **Plus de Login sur les pages** ni de formulaire de demande sur les fiches.
  Depuis le 13.11.2026, la gestion a son adresse :
  `https://gestion.fourseasonsproperties.ch` (rattachée au projet Pages par
  `deploy-myproperties.yml`). Sur le site lui-même, `/gestion/` et
  `/api/gestion/` ne répondent plus à un navigateur (404) ; seule Alix, avec sa
  clé (`Authorization: Bearer`), y passe encore.
- L'ancien accueil (feuilles et scripts du portefeuille et de la fenêtre de
  connexion) ne part plus.
- **La page du mot de passe** (Greg, vocal du 14.11.2026) : en anglais
  seulement, pour les deux langues et pour la porte d'un mandat confidentiel.
  Une photo de Genève en plein écran (`cologny-01-vue-lac.jpg`, copiée au
  déploiement sous `images/charte/acces-geneve.jpg`, seule photo servie avant
  le mot de passe), le logo en haut ; en bas à gauche « Where Elegance Meets
  Luxury Real Estate » seule (28 à 36 px selon la largeur, 30 px sur téléphone depuis le 17.11.2026), dans le
  sérif du logo (Instrument Serif), sur les trois sites et sur l'écran de
  bienvenue de Marbella (Greg, 15.11.2026, à la place de « Where Swiss
  Elegance meets luxury real estate » en 12 px sous le logo ; pas de titre
  « Four Seasons Properties », déjà dans le logo, Julien), puis le champ
  « Password » et « © 2026 Four Seasons Properties ». Plus de vidéo, de titre, de phrase ni de
  FR EN. Le worker n'y ajoute plus de phrase ; son refus s'y affiche en
  anglais, à la place de l'encart (`scripts/myproperties_page_acces.py`).

## 16. Le cadenas des cartes (les trois sites)

Demande de Greg du 15.11.2026, validée par Julien : cacher un bien depuis la
grille, d'un clic sur un petit cadenas en bas à droite de sa carte, et le
remettre d'un second clic, avec un mot de passe qu'il change dans la gestion.

- **Le geste** (`js/myproperties-cadenas.js`, posé sur l'accueil des trois
  sites par `scripts/myproperties-site-marbella.py`) : le premier clic ouvre
  une petite fenêtre en anglais (« Password », « Enter »), comme la page du mot
  de passe. Juste, le worker ouvre une session : un jeton signé (12 heures au
  plus) dans le cookie httpOnly `mp_cadenas`, sans durée, donc effacé à la
  fermeture du navigateur. Greg verrouille et déverrouille ensuite sans le
  retaper. Rien du mot de passe ne reste dans la page.
- **Le même état que « Masquée »** (`gestion/cadenas.mjs`) : verrouiller
  masque l'annonce (commit de `config/myproperties-objets.json` au nom du
  premier admin, « masquée par le cadenas du site »), déverrouiller l'affiche
  de nouveau. La gestion et Alix (`masquer_annonce` : « cache la villa de
  Cologny », « remets-la ») font le même geste, et la carte suit.
- **Ce que voit qui, et quand.** Greg voit la carte changer tout de suite.
  Après chaque masquage (cadenas, gestion ou Alix), la liste des slugs masqués
  est écrite dans R2 (`acces/caches.json`) ; le worker des trois sites la lit
  (10 secondes de cache) et, pour le visiteur, retire ces cartes de l'accueil
  et répond 404 sur leurs fiches : **verrouiller est immédiat**. Déverrouiller
  remet l'annonce dans la donnée : **le visiteur la revoit au redéploiement**
  (quelques minutes ; Marbella et Dubaï après le .ch). Le plan du site, lui,
  suit au redéploiement.
- **Les biens déjà masqués** n'ont pas de carte dans la grille publique. La
  chaîne range leurs cartes dans `cadenas/cartes.json`, que le worker ne sert
  jamais tel quel (404), seulement à une session ouverte : Greg les voit en fin
  de grille, cadenas fermé, photo pâlie, pour les déverrouiller.
- **Le mot de passe** : Réglages, « Cadenas des annonces », rangé chiffré avec
  les autres (`cadenas` dans `acces/mots-de-passe.json`). Il n'est vérifié
  que par le .ch, qui a `GESTION_SECRET` : les workers de Marbella et de Dubaï
  relaient le clic à `https://gestion.fourseasonsproperties.ch/api/gestion/cadenas/…`
  (entrer, état, basculer) et ne connaissent ni le mot de passe ni son
  empreinte. Le changer ferme les sessions ouvertes. Sans mot de passe fixé,
  le cadenas ne s'ouvre pas.
- **Les essais** : dix mauvais mots de passe en quinze minutes ferment le
  cadenas pour cette adresse IP seulement (dans D1, `gestion/essais.mjs`,
  comptés avant d'être vérifiés, adresses hachées) ; cinquante, toutes adresses confondues, le ferment pour
  tout le monde. Sur le .ch, l'adresse est `CF-Connecting-IP` ; les relais de
  Marbella et Dubaï joignent celle du visiteur dans `X-Cadenas-Visiteur`,
  signée avec `GESTION_ALIX_CLE`, que le .ch ne croit que si la signature
  tient. Sans cette clé sur le relais, tous ses clics comptent ensemble.
- **Un mandat hors marché** n'a pas de carte et ne passe jamais par le
  cadenas : l'API refuse de le verrouiller comme de le déverrouiller. Masqué
  puis remis par la gestion, il garde `prive` et son mot de passe.
- **Les portes d'abord** : sur le .ch, le cadenas ne répond qu'à qui a passé
  la porte du site ; sur Marbella et Dubaï fermés par Greg, pareil.
- Tests : `tests/cadenas.test.mjs`.

## 17. Les accès nominatifs (les trois sites)

Greg, vocal du 06.12.2026 : un identifiant et un mot de passe par personne, pour
Genève, Marbella et Dubaï ; la fréquence de connexion de chacune ; changer un
mot de passe quand il veut ; un accès permanent (un avocat le garde) ou
éphémère : 24 heures, 7 jours ou jusqu'à une date précise. Être prévenu de
chaque connexion. Tout dans la gestion ou par Alix, sans redéployer.

- **La gestion** : menu « Sites », « Accès » (sur téléphone, « Plus », « Accès
  aux sites »), administrateur seulement (`gestion/app/acces.js`). La liste se
  relit à chaque arrivée sur la page. Une ligne par personne : nom,
  identifiant, sites, « Permanent » ou l'échéance, dernière connexion et son
  site, nombre de connexions ; en dépliant, les entrées d'avant (date et site)
  et le nombre des 7 derniers jours s'il diffère du total. Gestes : Nouveau,
  Mot de passe (relu, à copier, ou Changer), Modifier (nom, sites, durée),
  Révoquer, Rétablir, Supprimer. Le texte copié : les adresses des sites,
  « Username: … », « Password: … », en anglais comme la page d'entrée.
- **Le tri** (Greg, vocal du 10.12.2026), comme les clients : « Les plus
  récents » (le dernier accès créé d'abord, champ `cree`) ou « Ordre
  alphabétique » ; un menu à côté de la liste sur ordinateur, la feuille
  « Trier » sur téléphone. Les accès révoqués ou expirés restent en bas.
- **Le mot de passe** : 16 signes parmi 32 (sans l ni 1, o ni 0), en quatre
  groupes, soit 80 bits (`genererMotDePasseAcces`, le même dans la gestion) ;
  douze caractères au moins pour un mot de passe saisi, et pas un des plus
  courants (une courte liste, ou moins de quatre signes différents).
- **Le stockage** (`gestion/personnes.mjs`), dans R2 (`PHOTOS`, déjà lié aux
  trois projets), sous `acces/` que le worker ne sert jamais :
  `personnes.json`, lu par les trois sites, ne porte que l'empreinte HMAC
  (`ACCES_SECRET`) de l'identifiant, l'empreinte PBKDF2 salée du mot de passe
  (`signature.mjs`), les sites, l'échéance et le moment où elle a été posée,
  la révocation et la version des sessions ; `personnes-fiches.json`, chiffré
  (`coffre.mjs`, `GESTION_SECRET`, gestion seule), le prénom, le nom,
  l'identifiant et le mot de passe avec son hash, pour le redonner. Un
  identifiant se corrige dans Modifier (Greg, 09.12.2026) : le nouveau attend
  dans la fiche avec son empreinte, la gestion ne le montre qu'une fois
  l'accès écrit, et il ferme les sessions ouvertes. Les accents de
  l'identifiant tombent (« Mélanie » devient « melanie », NFC ou NFD). Un mot
  de passe neuf y est
  rangé « en attente » avant d'écrire l'accès, et la gestion ne redonne que
  celui dont le hash est celui de l'accès, jamais un mot de passe qui n'ouvre
  pas. Un changement de mot de passe n'écrit la fiche qu'une fois : le mot
  de passe neuf y attend ; la gestion le lit déjà comme rangé, et il l'est
  dans la fiche au changement suivant. Chaque écriture dans R2 est conditionnelle (etag, ou
  « absent » pour la première) : la gestion répond 409 « réessayez » sur un
  conflit. Un objet des accès illisible : la
  gestion répond 503 sans rien écrire ; les sites gardent la dernière valeur
  lue, sinon coupent tout (commun compris). Un `personnes.json` illisible
  n'empêche ni de donner un mot de passe neuf à un site ni de le fermer.
  Supprimer efface l'accès d'abord, puis la fiche et l'historique ; un DELETE
  repris finit le ménage. Marbella et Dubaï vérifient sans `GESTION_SECRET`,
  avec `ACCES_SECRET` seul.
- **Les compteurs** (`gestion/compteurs.mjs`), hors de R2, qui n'accepte
  qu'une écriture par seconde sur un même objet : dans D1, par la liaison
  `COMPTEURS` (la base `fsp-acces-compteurs`, §6), une ligne par compteur mise
  à jour en une requête. Les essais (hachés en HMAC), les échecs par
  identifiant, les avis de connexion et de la veille déjà partis, et les
  entrées de chacun (nombre, première et dernière, par site, les 50
  dernières). Sans la liaison, ou si D1 ne répond pas, un repli en mémoire
  propre à chaque isolat, noté dans les journaux, et les entrées retournent
  dans `personnes-connexions.json` de R2, au mieux.
- **`ACCES_SECRET`** : la clé des empreintes d'identifiant, des essais et du
  cookie, la même sur les trois projets (§6). Sans elle, les accès nominatifs
  restent fermés : aucun identifiant demandé, aucun n'ouvre, la gestion n'en
  crée pas (503) et le mot de passe commun ouvre comme avant, sauf sur un
  site où il est coupé : celui-là reste fermé, on ne peut plus en couper
  d'autre, et la page Accès le dit en tête.
- **L'entrée** (`_worker.js`) : dès qu'une personne a un accès actif au site,
  la page du mot de passe montre « Username » avant « Password » (16 px d'air
  entre les deux sur ordinateur) ; après une erreur, l'identifiant reste dans
  son champ. Le cookie `mp_personne` vaut `id.version.fin.mac` (le mac, un
  HMAC par `ACCES_SECRET` de ces valeurs et du hash du mot de passe : qui lit R2
  ne le fabrique pas) : la session de 5 minutes se
  prolonge à chaque page, jamais au-delà de 12 heures ni de l'échéance ;
  changer le mot de passe, révoquer, rétablir ou laisser expirer ferme les
  sessions ouvertes (10 secondes au plus, le cache). Chaque essai est compté
  avant d'être vérifié : cinq échecs en quinze minutes sur un identifiant
  depuis une adresse, ou dix depuis une adresse, ferment l'entrée par
  identifiant à cette paire ou à cette adresse. Une adresse IPv6 compte par
  son préfixe /64. Jamais à l'identifiant pour tous : un tiers qui connaît le
  nom ne ferme pas la porte à la bonne personne. Les échecs d'un
  identifiant, toutes adresses confondues, ralentissent chaque réponse à
  partir du troisième : 200 ms de plus par échec, 3 secondes au plus, le bon
  mot de passe passe toujours. Aucun plafond global. Le bon mot de passe d'un
  accès qui n'ouvre pas ce site (autre site, expiré, révoqué), ou le mot de
  passe commun du site, ne compte pas comme un échec ; le premier est refusé
  avec le même message.
- **Les avis à Greg** : à une entrée (au plus un par personne et par site
  toutes les dix minutes), la veille de la fin d'un accès
  éphémère qui durait plus de 24 heures quand son échéance a été posée (créé
  ou prolongé ; vérifiée en passant, à une entrée, une page servie ou une
  lecture de la liste par le socle, au plus une fois par dix minutes et par
  isolat ; le socle la lit toutes les heures dans la branche `greg-acces-socle`
  de megga-agents, pas encore fusionnée), au troisième échec écrit sur un
  identifiant qui existe, toutes adresses confondues. Le site envoie `{evenement, id, site, t}` au socle MEGGA
  (`versSocle(env, "acces", …)`, route `POST /site/<client>/acces` de la
  porte), où Alix répond depuis le 16.11.2026 ; le socle retrouve le nom dans
  la gestion et écrit à Greg. Sans `SOCLE_URL` et `SOCLE_SITE_CLE`, rien ne
  part. Sur un 502 du socle (avis non parti) ou une erreur réseau, un second
  essai court, une seule fois, après la réponse ; une veille qui ne part pas
  n'est pas gardée notée et repart au passage suivant. Un avis qui échoue
  n'empêche jamais d'entrer.
- **Alix** (socle MEGGA, dépôt megga-agents, `packs/immobilier/acces.py`) :
  lister, créer, redonner le mot de passe, prolonger, révoquer, avec les
  droits du compte du numéro (administrateur) ; créer, prolonger et révoquer
  après un oui. Le mot de passe part seul dans la conversation. Modifier,
  rétablir, supprimer et couper le mot de passe commun restent à la gestion.
  L'ancien Worker `fourseasons-alix` ne reçoit plus rien et n'est pas touché.
- **Le mot de passe commun** (`MYPROPERTIES_ACCES` ou celui de la gestion pour
  Genève, celui de la porte pour Marbella et Dubaï) reste un secours :
  identifiant vide, ou après un identifiant, il ouvre comme avant. Greg le coupe site par site (section
  « Mot de passe commun » de la page Accès, pour les sites fermés seulement),
  si un accès permanent ouvre ce site ; révoquer, supprimer, rendre éphémère ou
  retirer de ce site le dernier accès permanent est alors refusé, et la page
  signale un site coupé sans accès actif. Fermer un site (gestion ou Alix) ou
  lui donner un mot de passe neuf rétablit son mot de passe commun, une fois
  le mot de passe du site écrit ; tant qu'il est coupé, Réglages dit « Coupé »
  au lieu du mot de passe à donner aux visiteurs, avec « Générer » à côté.
  Couper demande une confirmation, comme décocher « Avec mot de passe » dans
  Réglages, qui rend le site visible par tout le monde.
- Les biens hors marché et le verrou des fiches gardent leur propre mot de
  passe et leur compteur (`gestion/essais.mjs`, dans D1).
- **Les autres essais de mot de passe** (`gestion/essais.mjs`, 23.12.2026),
  dans D1 eux aussi, comptés avant d'être vérifiés et rendus s'ils n'étaient
  pas un échec, par quart d'heure : dix par adresse sur un bien (deux cents
  pour tous), dix par adresse sur le mot de passe commun d'un site ou la porte
  d'un site public, dix par adresse sur le cadenas (cinquante pour tous), dix
  par adresse et cinq par compte et adresse sur la connexion à la gestion,
  jamais par compte seul. Les demandes d'information : cinq par heure et par
  adresse ; au-delà de cent avis par heure, elles restent rangées sans avis à
  Greg. Si D1 ne répond pas, la porte des biens se ferme ; les autres comptent
  en mémoire, par isolat.
- **Les cookies des mots de passe** (`mp_acces`, `mp_porte`, `mp_offmarket_*`,
  `mp_bien_*`) valent un HMAC de leur nom et de l'empreinte du mot de passe,
  avec `ACCES_SECRET` : connaître un mot de passe ne suffit plus à fabriquer
  le cookie sans passer par le compteur.
  Marbella et Dubaï ouverts au public ne demandent rien : les accès nominatifs
  servent quand Greg les ferme (§11, §12).
- Tests : `tests/personnes.test.mjs` ; l'écran sur téléphone dans
  `tests/gestion-telephone.test.mjs`.

### 17 bis. Les biens par accès (Greg, vocal du 09.12.2026)

« Je choisis si cette personne, je veux bloquer tous les biens […], je peux
laisser ouvert quatre, et puis je peux locked les autres. » Pour chaque accès
nominatif, Greg choisit les biens que la personne ouvre et ceux qui restent
bloqués pour elle. Rien d'autre ne change : le cadenas qui masque un bien pour
tous (§16), le verrou des fiches par site, la porte des sites, le mot de passe
commun et les mandats hors marché restent tels quels. Un visiteur entré par le
mot de passe commun, un site ouvert à tous ou un site public sans porte ne
voient aucune différence : seule la session d'une personne (`mp_personne`,
quand c'est elle qui l'admet) est touchée.

- **Le réglage**, dans `acces/personnes.json` (lu par les trois sites), champ
  `biens` de chaque accès : `null` (tout ouvert, comme avant) ou
  `{ autres, liste: { <slug>: règle } }`. Une règle vaut `"ouvert"` ou
  `{ carte: "cadenas" | "masquee", flou, texte, mdp }` ; `autres` vaut pour
  tout bien absent de la liste, un bien neuf compris. Bloquer par défaut :
  carte avec cadenas, photo nette, texte visible, mot de passe du bien
  accepté. Une règle illisible vaut ce blocage, jamais « ouvert »
  (`regleDuBien`, `gestion/personnes.mjs`).
- **Les routes** (administrateur) : `PUT /personnes/<id>`
  `{ biens, biensAvant }` (la gestion seule ; `biensAvant` porte les biens lus
  à l'ouverture de la fenêtre, et la route refuse en 409 s'ils ont changé
  depuis ou s'il manque) ; `PUT /personnes/<id>/biens/<slug>` `{ regle }` (la gestion
  et Alix, pour la seconde étape sur WhatsApp ; la gestion y joint
  `regleAvant`, la règle qu'elle a lue, et reçoit 409 avec la personne à jour
  si elle a changé depuis ; Alix n'envoie que la règle) ; `PUT /personnes/flous`
  (la gestion seule). `GET /acces` rend `reserves`, les biens bloqués avec
  mot de passe pour au moins un accès, et leur donne un mot de passe de verrou
  neuf ou non brûlé, sans changer l'état du verrou du site
  (`completerBiens`, `gestion/acces.mjs`) : rien n'est écrit s'il ne manque
  rien, le verrou s'écrit sous condition (etag), une bascule de Greg faite
  pendant ce temps l'emporte, et un échec d'écriture ne fait pas tomber la
  réponse (la lecture suivante recommence).
- **Sur les sites** (`_worker.js`, `biensDeLaPersonne` et `marquerBiens`),
  avant le verrou des fiches et avant les photos servies à qui a ouvert un
  bien sous ce verrou. Carte masquée : la carte disparaît de l'accueil, la
  fiche, `/en/`, les documents, les photos et les vidéos répondent 404. Carte
  avec cadenas : la carte reste avec `data-bloque` ; la fiche, `/en/` et les
  documents servent la page « Ce bien est réservé. » / « This property is
  reserved. », avec le champ du mot de passe si le mot de passe du bien est
  accepté (le mot de passe du verrou, `cles.<slug>`, brûlé après usage, cinq
  minutes), sans champ sinon (la phrase de la page devient « This property
  is reserved. »). Les photos et les vidéos d'un bien bloqué sont
  refusées, sauf la photo nette de sa carte (cadenas, sans flou, texte
  visible) et pendant une visite ouverte. Tout cela par l'adresse directe
  aussi, et en `Cache-Control: private, no-store`. Un bien au texte caché
  répond 404 par son slug (fiche, `/en/`, documents) : sa page « réservé »
  ne s'atteint que par le jeton de sa carte. Un bien caché pour tous (§16)
  et bloqué pour elle répond 404, sous son jeton aussi, et `/__acces` refuse
  son mot de passe sans le vérifier ni le brûler, comme pour une carte
  masquée ou un texte caché demandé par son slug. Le plan du site
  (`/sitemap.xml`), qui nomme chaque bien, lui répond 404. La carte que rien
  n'ouvre (`data-bloque=""`) porte `aria-disabled="true"` et
  `tabindex="-1"`, et son cadenas « Réservé » ne prend pas le focus
  (`js/myproperties-cadenas.js`).
- **Le flou** : la carte reçoit, à la place de sa photo, une vignette de
  16 px de large, en JPEG, que le navigateur étire et floute (`.mb-flou`). La
  gestion la calcule dans le navigateur de Greg (canvas) quand il enregistre
  un bien flouté, et la range dans R2 (`acces/flous.json`, 2 000 au plus). La
  construction n'a pas les photos de Marbella et de Dubaï (dans R2), et le
  redimensionnement d'images de Cloudflare demande une URL publique de
  l'image, que la porte ferme : ni l'un ni l'autre ne sert. Sans vignette, la
  carte floutée n'a pas de photo, jamais la photo nette.
- **Le texte caché** : le titre, le quartier, le prix, `alt`, `data-cherche`,
  `data-prix` et `data-loyer` quittent le HTML envoyé, et le slug aussi : la
  carte mène à `/property/~<jeton>` et sa photo nette à `/images/~<jeton>`
  (16 signes du HMAC `ACCES_SECRET` de `carte:<id>:<slug>`), que le worker ne
  résout que pour cette personne.
- **Le manifeste** `cadenas/biens.json`, écrit par la construction pour
  chaque site (`scripts/myproperties-site-marbella.py`, `biens_par_photo`) et
  jamais servi (le worker refuse `/cadenas/`) : `{ cartes: { <slug>: image },
  photos, videos, documents: { <nom>: [<slug>] } }`, l'image de la carte
  comprise, les vidéos rangées dans R2 (pas un lien externe) et les PDF de
  la gestion (`<slug>-<nom>-<4 signes>.pdf`). Une vidéo dont le nom n'est pas
  son slug (`marbella-villa-aguila.mp4`, du bien
  `marbella-villa-aguila-monte-halcones`), ou partagée par deux biens
  (`marbella-casa-blanche.mp4`), se rattache ainsi à chacun. Le worker ne
  garde en mémoire qu'une lecture réussie, une fois par isolat (environ
  310 Ko sur Marbella) ; ratée, il le relit à la requête suivante. Un
  fichier arrivé depuis le dernier déploiement se rattache au plus long slug
  connu que suit « - » ou « . » au début de son nom. Tant que le manifeste
  manque, une personne à liste ne reçoit ni photo, ni vidéo, ni document
  qu'on ne sait pas rattacher ; rien ne change pour les autres.
- **Le verrou des fiches** s'en sert aussi : les documents d'un bien
  (manifeste, ou le nom du document et les biens du verrou) demandent son
  mot de passe sous le verrou, ce que la forme `<slug>-doc-…` attendue
  jusque-là ne faisait jamais. Qui a ouvert un bien sous le verrou ne reçoit
  par ce chemin que les photos et les vidéos de ses biens ouverts, et les
  fichiers communs du site (`FICHIERS_DES_SITES`, le fond de la page
  d'accès) : sa fiche n'en montre pas d'autre. Le reste suit la porte.
- **Limite connue** : une personne à liste qui efface son cookie
  `mp_personne` redevient un visiteur sans session ; sous le verrou du site,
  le mot de passe de verrou d'un bien (s'il lui a été donné) lui ouvre ce
  bien comme à n'importe qui, même si sa liste dit `mdp: false`. Le verrou ne
  sait pas qui tape le mot de passe ; seul ce mot de passe, brûlé après
  usage, protège le bien.
- **La gestion** (`gestion/app/acces.js`) : « Biens » dans la ligne dépliée
  d'un accès ouvre la fenêtre Biens (les biens des sites de la personne, sans
  les mandats hors marché ni les archivés ; une case par bien, cochée quand
  il est ouvert). « Tout ouvrir » règle tous les biens et `autres`, ou les
  seuls biens trouvés pendant une recherche ; un bien archivé garde son
  blocage. « Bloqués » porte les réglages, communs à tous (Carte masquée,
  Photo floutée, Texte caché, Mot de passe du bien) ou propres à un bien
  sous sa flèche ; les communs sont ceux d'`autres`, ou à défaut ceux du
  plus grand nombre de biens bloqués. La ligne de l'accès dit « N biens ouverts sur M ». À la création d'un
  bien, une fenêtre « Accès à ce bien » montre une case par accès actif qui a
  une liste et ouvre ce site, cochée quand le bien lui est ouvert ; « Enregistrer » relit les
  accès, corrige les choix affichés qui ne sont plus vrais (la question reste
  alors ouverte), puis n'envoie que les choix changés ; « Plus tard » laisse
  le bien suivre `autres`. La fiche d'un bien de `reserves` montre son mot de
  passe.
- **Pas encore** : Alix sur WhatsApp (« ouvre la villa de Cologny à
  Mélanie », et la question quand elle crée un bien) se fait dans le socle
  (megga-agents, `packs/immobilier/acces.py`) avec la route
  `PUT /personnes/<id>/biens/<slug>`, prête. D'ici là, un bien créé par Alix
  suit `autres`.
- Tests : `tests/personnes.test.mjs` (les sites et les routes),
  `tests/verrou.test.mjs` (les documents et les photos sous le verrou),
  `tests/sites-grille.test.mjs` (le manifeste),
  `tests/sites-navigateur.test.mjs` (le cadenas « Réservé » au clavier),
  `tests/gestion-navigateur.test.mjs` et `tests/gestion-telephone.test.mjs`
  (la fenêtre Biens et la question).

## 8. La gestion des annonces (`/gestion/`)

Le bouton « Login » du site (à la place de « Déposer une annonce », posé par
`scripts/myproperties-login.py`) mène à `/gestion/` : la gestion de Greg,
branchée sur la vraie donnée. Un courtier y gère ses annonces ; un compte
`admin` les gère toutes. Alix Four Seasons fait les mêmes gestes à distance,
sur WhatsApp, pour Greg et Julien ; depuis le 16.11.2026 elle tourne sur la
plateforme megga-agents (l'ancien code, dossier `alix/`, n'est plus en service).

**L'interface** (refaite le 19 et 20.11.2026, maquette validée par Julien, même
base que l'ancienne : rail bleu nuit, grands titres, cartes photo) :
`gestion/index.html` et `gestion/app/`, en JavaScript simple, sans React ni
Babel ; Motion (`/js/motion.js`) pour les fondus. Greg arrive toujours sur
**Genève** (à la connexion comme à chaque retour), puis Dubaï, Marbella ou tout
le portefeuille, dans cet ordre ; sans le rail (téléphone, iPad vertical), les
trois sites sont en tête de page. La fiche a une colonne à droite (documents,
vidéos, propriétaire, recherches), la visibilité se choisit en un geste (en
ligne, privée, masquée), « Modifier » s'ouvre en panneau à droite (Prix, Les
textes, Le bien), la nouvelle annonce en quatre étapes (le lieu, le bien, les
textes, les photos) puis « Créer cette annonce ? ». Les listes déroulantes sont
dessinées (jamais celles du système). Les photos des cartes se chargent à
l'approche de l'écran et apparaissent en fondu. Mesure du 20.11.2026 (Chromium,
`npm run test:navigateur`) : chaque geste se calcule en moins de 20 ms et
s'anime à 60 images par seconde, sans image perdue ; processeur ralenti quatre
fois, une seule image à 33 ms.

**Les paramètres d'Alix** (lot 8, 19.11.2026) : la page Paramètres de la
gestion enregistre, par `gestion/alix-reglages.mjs` (R2 chiffré,
`acces/alix-reglages.json`, administrateur seulement), la voix (modèle,
vitesse, ton), les modèles (principal, secours), les réactions, l'humeur avec
Greg, le mot du matin et l'accueil des visiteurs (traduit en anglais). Alix les
relit avant chaque réponse, avec sa clé, et les pose par-dessus sa version de
l'atelier sans redémarrer (megga-agents, `packs/immobilier/reglages.py`). Les
autres paramètres de la page attendent leur code chez Alix et le disent.

**Sur iPad** (Greg, 17.11.2026) : sous 1100 px de large, la gestion prend son
interface d'une colonne (celle du téléphone), donc aussi sur un iPad tenu
verticalement (820 à 1024 px) ; au-dessus, l'interface de l'ordinateur, qui
tient en 1100 px (iPad mini à l'horizontale : 1133). Elle en demandait 1180 :
un iPad vertical la coupait à droite.

**L'accroche et la description** (Greg, 17.11.2026) : sans plafond de
caractères (l'accroche était limitée à 1000, un paragraphe à 3000) ; les
titres restent à 140. La « Présentation » de la fiche d'un bien, dans la
gestion, montre l'accroche puis la description entière (elle ne montrait que
l'accroche). **L'anglais se traduit tout seul** (Julien, 19.11.2026) : la
gestion ne demande plus que le français (titre, accroche, description,
adresse) ; à l'enregistrement et à la création, `gestion/traduction.mjs`
traduit par Gemini (même modèle que la rédactrice d'Alix), avec les mêmes
blocs que le français. En modification, seuls les champs changés sont
retraduits. Si la traduction échoue, rien n'est enregistré et la gestion le dit.
Ce qu'Alix donne en `en` n'est jamais retraduit. Deux réglages sur le projet Pages
`myproperties-preview` (la gestion ne tourne que là) : `GEMINI_API_KEY` (secret) et,
facultatif, `GEMINI_MODELE`. Les titres des PDF et des vidéos gardent leur saisie anglaise
(préremplie : « Brochure », « Tour »).

**La connexion.** Sur toutes les pages publiées, « Login » ouvre une fenêtre
sur la page même (`dialog#connexion`, posée par `myproperties-portefeuille.py`,
menée par `js/myproperties-connexion.js`) : adresse et mot de passe, « Connexion
en cours » pendant la vérification, puis « Vous êtes connecté » avant d'ouvrir
la gestion. Une session déjà ouverte est reconnue (`/gestion/session`). Sans
JavaScript, `/gestion/connexion` fait la même chose sur sa propre page.

**Fermée après 15 minutes sans activité** (Greg, 15.11.2026 ; 15 minutes au
lieu de 5 depuis le 09.12.2026). Le cookie de session dure 15 minutes et chaque requête de la session le renouvelle
(`DUREE_SESSION`, `prolonger` dans `gestion/serveur.mjs`). Dans la page,
`gestion/app/api.js` guette le clavier, la souris, le toucher et le
défilement : tant qu'il y en a, il le signale au plus toutes les 20 secondes
par `/gestion/session`, qui prolonge la session ; après 15 minutes sans rien,
il passe par `/gestion/deconnexion` (en GET) et revient à l'écran de connexion.
Alix, qui n'a pas de cookie, n'est pas concernée.

**Les brouillons** (Greg, 09.12.2026), `gestion/app/brouillons.js` : la saisie
en cours d'un contact ou d'une annonce reste dans le navigateur (localStorage),
par compte et par fiche, champs changés seulement, chacun avec sa valeur
d'origine ; rien ne part au serveur avant « Enregistrer ». À la réouverture, un
champ modifié ailleurs entre-temps ne revient pas. Effacés à l'enregistrement,
à « Annuler » ou « Abandonner », après 24 heures, et à « Se déconnecter » :
la déconnexion volontaire poste `/gestion/deconnexion`, qui répond
`Clear-Site-Data: "storage"` (les cookies restent). La fin pour inactivité les
garde.

**Les mots de passe.** Depuis le 12.11.2026, Grégory les change lui-même dans
la gestion, et ils s'appliquent tout de suite, sans redéploiement :
- le **mot de passe du site** (bouton « Mot de passe du site » en haut,
  administrateurs seulement) ;
- celui de **chaque bien privé** (bouton « Accès » d'une annonce : Public ou
  Privé, le mot de passe, « Générer » et « Copier », qui copie le lien et le
  mot de passe prêts à transmettre). Une annonce peut aussi être créée privée ;
- celui du **cadenas des cartes** (Réglages, « Cadenas des annonces »,
  administrateurs seulement, ni Alix ni un courtier), §16.

Ils sont rangés chiffrés dans R2 (`acces/mots-de-passe.json`, clé tirée de
`GESTION_SECRET`, jamais servi par le site), lus par `_worker.js` via
`gestion/acces.mjs`. Les variables de Cloudflare (`MYPROPERTIES_ACCES`,
`MYPROPERTIES_OFFMARKET_<CLE>`) ne servent plus que de repli, tant qu'aucun
mot de passe n'a été fixé dans la gestion. Changer un mot de passe ferme la
porte à ceux qui étaient entrés avec l'ancien. Passer un bien en privé ou en
public est un commit : le site se refait en quelques minutes. Alix n'en
change aucun ; elle lit seulement celui d'un bien privé, pour le courtier du
bien ou un admin, afin de le joindre au message à transférer à un client
(jamais celui du site).

**Le circuit.** Enregistrer = un commit de `config/myproperties-objets.json`
sur `main` par l'API GitHub (« git data » : le fichier dépasse 1 Mo, au-delà
duquel l'API « contents » ne le rend plus), au nom du courtier. Une photo ou
un PDF part d'abord dans R2, puis s'inscrit dans l'annonce et dans
`config/myproperties-photos-r2.txt`, dans le même commit. Si la branche a
bougé entre-temps (le déploiement recommite les pages), l'écriture est
relue et rejouée, trois fois au plus. Le workflow de déploiement
rejouait alors `scripts/myproperties-reconstruire.sh` (retiré le 18.12.2026), recommitait les pages
régénérées et republiait les trois sites. Quand le commit ne touche que
`objets.json` et `photos-r2.txt`, `npm test` tourne à part (job `tests`,
qui passe au rouge sans retenir les sites) ; un commit de code, lui, passe
les tests avant de publier. Le site est à jour quelques minutes après
l'enregistrement. Pas de base de données :
l'historique des annonces est celui du dépôt.

**Ce qui se modifie** : titre, accroche, description (paragraphes, intertitres
« ## », listes « - »), prix ou loyer, en français et en anglais. Le prix
anglais (`en.prix`) s'écrit tout seul. La forme des deux descriptions doit
rester jumelle : le serveur refuse sinon.

**Ce qui se crée, s'ajoute ou se retire** :

- *Nouvelle annonce* : commune du site ou n'importe quelle commune de Suisse (voir « Les communes » ci-dessous), type parmi ceux
  que le châssis sait traduire, vente ou location, prix, adresse et textes
  dans les deux langues, chiffres clés facultatifs. Sans photo, elle reste
  hors ligne (`myproperties-annonces.py` la reporte) : sa première photo la
  publie et devient sa vignette (`carte`).
- *Photos* — JPEG, PNG ou WebP, 15 Mo chacune, 25 par envoi, 80 par annonce ;
  rangées dans R2 sous `<slug>-NN-xxxx.jpg`, légendées dans les deux langues.
- *Ranger les photos* : remettre dans l'ordre, choisir la couverture, en
  retirer (`PUT /api/gestion/annonces/<slug>/photos`, `gestion/photos.mjs`,
  avec la liste lue et la nouvelle : si les photos ont changé entre-temps,
  rien n'est écrit). La couverture est la première photo et la vignette
  (`carte`) : quand elle change, la vignette suit, et l'ancienne vignette à
  part des biens d'origine sort de la liste R2. Une photo retirée sort de
  l'annonce et de la liste R2 mais reste dans R2 ; sans plus aucune photo,
  l'annonce sort du site, et les facettes se recomptent.
- *PDF* (plaquette, plans) — 30 Mo, 20 par annonce ; rangés dans R2 sous
  `documents/<fichier>`, servis sous `/documents/<fichier>` derrière les
  mêmes portes que la fiche (celle du mandat pour un bien off-market).
  La fiche les affiche en liste de liens, sous « Documents », titrés dans
  chaque langue.
- *Retirer du site* — l'annonce sort de la donnée et de la liste R2 ; sa
  fiche est purgée à la génération. Les fichiers restent dans R2 : annuler
  le commit rétablit tout.

Chacun de ces gestes change le nombre de biens de certaines facettes : la
phrase anglaise de chaque facette (`en.resume`) est recalculée au même
moment (`resumesAnglais()`, jumelle de `resume()` de
`myproperties-listings.py`), sans quoi le contrôle des traductions
arrêterait le déploiement.

**Les communes** (Julien, 12.11.2026 : « si demain j'ai besoin de publier une
annonce dans une commune en Suisse, je fais comment ? »). Une annonce peut
être créée dans n'importe quelle commune de Suisse, depuis /gestion/
(« Autre commune… »), par Alix ou par son formulaire WhatsApp. La gestion la
retrouve dans la liste officielle de l'Office fédéral de la statistique
(`gestion/communes-suisses.mjs`, 2 110 communes, refaite par
`node scripts/myproperties-communes-suisses.mjs` après des fusions de
communes), et la première annonce y crée la commune sur le site : sa facette
dans `config/myproperties-objets.json`, d'où sa page, son nom anglais et sa
phrase de résumé (`gestion/communes.mjs`). Le nom s'écrit comme la liste
officielle (« Collonge Bellerive » devient Collonge-Bellerive) ; un nom
inconnu est refusé avec les communes proches (« Colonier » : Cologny ?) ; un
nom porté par plusieurs communes demande le canton (« Buchs SG » donne
Buchs (SG)). Hors de Suisse (Marbella, Dubaï, la France voisine), la commune
n'est créée que si on le confirme (« Hors de Suisse » dans /gestion/,
`hors_suisse` pour Alix, après l'accord de Greg). La chaîne entière
(`reconstruire.sh`, ses 15 contrôles et les traductions) a été rejouée avec
une commune nouvelle : page créée, annonce au portefeuille, rien d'autre ne
bouge.

**Ce qui est masqué** : les modules de la maquette qui tournaient sur des
données de démonstration (tableau de bord, agenda, pipeline, contacts, réseau
off-market, statistiques, visites). Ils n'enregistraient rien.

**La vitrine des partenaires et les références.** `GET /api/gestion/vitrine`
(`gestion/vitrine.mjs`) donne à Alix les biens du courtier de la session tels
qu'elle peut en parler aux partenaires de Greg : référence, type, vente ou
location, commune, chambres, pièces, surfaces, trois atouts au plus,
off-market ou non. Jamais de prix, d'adresse, de lien, de titre ni de texte ;
ni les biens masqués, ni ceux sans photo. La recherche « plus ou moins » s'y
fait aussi, puisque le prix ne quitte pas le serveur : 70 à 110 % du budget
dans la même devise (et la même période pour un loyer), la même famille de
type (maison, appartement, terrain, bureau), l'une des communes données ; un
prix sur demande se juge sur le reste ; une chambre de moins et 85 % de la
surface passent encore. Seuils à ajuster selon les retours de Greg.

`POST /api/gestion/vitrine/correspondances` sert l'effet réseau (phase 2) :
Alix y envoie les recherches qu'elle garde pour les clients des partenaires
et la référence d'un bien, et la gestion dit, selon la même règle, lesquelles
il sert ; le prix ne quitte toujours pas le serveur. Un bien qui reçoit sa
première photo (il entre en ligne) est signalé à Alix par la liaison de
service `ALIX` du projet Pages (`POST /bien`, avec `GESTION_ALIX_CLE`, après
la réponse : `waitUntil`) ; sans la liaison, rien ne part, et rien ne
change pour la gestion.

**Les recherches des clients, le propriétaire et le partage** (Greg,
15.11.2026, validé par Julien). Dans la gestion :

- *Recherches* (barre de gauche, sous Clients) : les recherches des clients
  de Greg. Un client (nom ; téléphone et e-mail facultatifs) et ses critères :
  vente ou location, communes ou zones, type (maison, appartement, terrain,
  bureau), budget minimum et maximum et sa devise (et la période d'un loyer),
  chambres et surface au moins, notes. Créer, modifier, supprimer ; chaque
  recherche montre les biens qui lui correspondent, et chaque fiche de bien les
  recherches qu'il sert (« Recherches »).
- La correspondance suit la règle « plus ou moins » de la vitrine
  (`ecartBien`, `gestion/vitrine.mjs`) sur tous les biens de l'agence, masqués
  exceptés, off-market compris : prix de 90 % du minimum (ou 70 % du maximum,
  sans minimum) à 110 % du maximum, même devise et même période, même famille
  de type, une chambre de moins et 85 % de la surface passent. Les communes ou
  zones se lisent dans la commune et le quartier du bien. Un prix sur demande
  se juge sur le reste.
- Sur la fiche d'un bien : *Propriétaire* (nom, téléphone, e-mail, adresse) et
  *Partage* (en direct, ou partagé avec une agence, un agent, un contact).

Ce sont des données personnelles : **jamais dans `config/`** (publié avec le
site), jamais sur les sites, jamais vers un visiteur ou un partenaire. Elles
sont rangées chiffrées dans R2 (`acces/clients.json`, AES-GCM, clé tirée de
`GESTION_SECRET`, comme les mots de passe ; le worker ne sert aucune clé
`acces/…`), lues et écrites par `gestion/clients.mjs` (`/api/gestion/clients`,
`/api/gestion/clients/recherches[/<id>[/biens]]`,
`/api/gestion/annonces/<slug>/prive`), sans commit. Un courtier voit ses
recherches, un admin toutes ; le privé d'un bien suit les droits sur le bien.
Changer `GESTION_SECRET` rend le fichier illisible (la gestion s'arrête alors
plutôt que de l'écraser) : le déchiffrer avec l'ancien avant de changer.
Une annonce supprimée garde son privé dans le fichier (comme ses photos dans R2).

Chaque bien a une référence : celle de Greg, ou une référence opaque de la
même forme (« XXXX-XXXX », sans 0, O, 1, I ni L), qui ne dit ni la commune ni
le type. Les 137 biens qui n'en avaient pas l'ont reçue le 12.11.2026
(`scripts/myproperties-references.mjs`, retiré le 18.12.2026 quand les
annonces ont quitté `config/`) ; une annonce créée sans référence en reçoit une, et une
référence déjà prise est refusée. Elle est rangée dans le champ `reference`,
hors du tableau des détails : les pages publiques ne changent pas.

| Fichier | Rôle |
|---|---|
| `templates/myproperties/gestion/serveur.mjs` | connexion (formulaire ou JSON), sessions (cookie ou clé d'Alix), modification d'une annonce ; importé par `_worker.js`, jamais servi |
| `templates/myproperties/gestion/signature.mjs` | empreinte PBKDF2 des mots de passe et signature HMAC du cookie de session |
| `templates/myproperties/gestion/actions.mjs` | les autres routes : résumé, création, retrait, photos, PDF |
| `templates/myproperties/gestion/photos.mjs` | ranger les photos d'une annonce : ordre, couverture, retrait ; leurs légendes, traduites |
| `templates/myproperties/gestion/annonces.mjs` | la logique : construire une annonce, nommer les fichiers, recompter les facettes |
| `templates/myproperties/gestion/depot.mjs` | lecture et écriture de la donnée dans GitHub (API git data) |
| `templates/myproperties/gestion/fiche.mjs` | la fiche d'une annonce, en français ou en anglais, pour le PDF d'Alix |
| `templates/myproperties/gestion/vitrine.mjs` | la vitrine des partenaires : sans prix ni adresse, et la recherche « plus ou moins » |
| `templates/myproperties/gestion/clients.mjs` | les recherches des clients, le propriétaire et le partage des biens : chiffrés dans R2, jamais dans le dépôt |
| `templates/myproperties/gestion/references.mjs` | les références opaques des biens qui n'en ont pas |
| `templates/myproperties/gestion/index.html` | la page de la gestion (rail, plan de travail, fenêtres) |
| `templates/myproperties/gestion/app/` | l'interface : `api.js` (appels, session de 15 minutes), `brouillons.js` (saisies en cours), `socle.js` (état, lecture des annonces, Genève par défaut), `vues.js`, `fenetres.js`, `actions.js`, `reglages.js`, `parametres.js`, `menus.js`, `evenements.js`, `app.css`, `lieux.json` (communes suisses avec codes postaux, Haute-Savoie, Ain, quartiers de Dubaï et de Marbella) |
| `templates/myproperties/gestion/bien.mjs` | « Le bien » : chiffres, type, transaction, adresse, commune ou quartier, avec détails, clés, anglais et facettes |
| `templates/myproperties/gestion/documents.mjs` | retirer un PDF |
| `templates/myproperties/gestion/alix-reglages.mjs` | les paramètres d'Alix réglés par Greg |
| `templates/myproperties/gestion/coffre.mjs` | un objet JSON chiffré dans R2 (clients, paramètres d'Alix) |
| `templates/myproperties/gestion/app/mobile.js`, `app/mobile.css` | la gestion au doigt (V2.2.0) : menu « Plus » du bas (réglages, paramètres d'Alix, déconnexion, version), filtres en feuille, liste avec le prix, fiche (photos balayées, visibilité en menu, panneaux repliés avant la description), photos rangées par appui long, champs en 16 px, cibles de 44 px |
| `templates/myproperties/gestion/manifest.webmanifest`, `gestion/icones/` | la gestion sur l'écran d'accueil (monogramme sur bleu nuit, ouverture en plein écran) ; servis sans session, comme les polices |
| `tests/gestion-telephone.test.mjs` | le parcours au doigt, iPhone simulé : `npm run test:navigateur` le joue après celui de l'ordinateur |
| `templates/myproperties/gestion/app/versions.js` | le numéro de version (V2.1.0 au 20.11.2026), en petit sous Réglages et Déconnexion, et la page des versions : une version de plus, une entrée en tête de la liste, avec sa date et ce qui change |
| `tests/gestion-bien.test.mjs`, `tests/gestion-fichiers.test.mjs`, `tests/gestion-alix-reglages.test.mjs` | le bien, les PDF et légendes, les paramètres d'Alix |
| `tests/gestion-navigateur.test.mjs` | le parcours de Greg dans Chromium (connexion puis Genève, sites, fiche, Modifier, photos, nouvelle annonce, réglages, paramètres d'Alix, téléphone et iPad) et la mesure de fluidité : `npm run test:navigateur`, à part de `npm test` |
| `scripts/gestion-compte.mjs` | fabrique l'entrée d'un compte (empreinte PBKDF2) |
| `tests/gestion.test.mjs` | 45 cas : connexion (dont la fenêtre du site), droits, conflits, validation, prix, dépôt |
| `tests/gestion-annonces.test.mjs` | 93 cas : clé d'Alix, création, photos (ajout, ordre, couverture, retrait), PDF, retrait, fiche, mots de passe, facettes |
| `tests/gestion-vitrine.test.mjs` | 35 cas : références, vitrine (rien ne sort, off-market, masqués, autres courtiers), « plus ou moins », correspondances, signal d'un bien mis en ligne |
| `tests/gestion-clients.test.mjs` | 43 cas : recherches (création, modification, droits, matching), propriétaire et partage (rien dans le dépôt, chiffré, droits), règle « plus ou moins », session de 15 minutes |
| `tests/cadenas.test.mjs` | 40 cas : cadenas des cartes (porte, session, essais, masquage, visiteur, hors marché, relais de Marbella) |
| `tests/sites-grille.test.mjs` | 19 cas : Tout, À vendre, À louer posés par le module de tri (deux langues, absent sans location), le loyer ramené au mois, et les photos protégées branchées sur la grille et les fiches |
| `tests/sites-navigateur.test.mjs` | la grille et la fiche des trois sites dans Chromium, ordinateur, iPhone et iPhone couché : le choix avec recherche, Type, Prix et Trier, les loyers triés au mois, les familles de Type sous « À louer », la bande de 1440 à 320 px en français et en anglais (16 px d'air, rien de coupé ni de débordant) ; clic droit, appui long et glisser retenus sur les photos, galerie et visionneuse intactes (`npm run test:navigateur`) |
| `tests/gestion-faux.mjs` | fausse API GitHub et faux R2 des fichiers de tests |

**Variables** (Cloudflare Pages → `myproperties-preview`, en secret) :
`GESTION_COMPTES` (tableau JSON des comptes), `GESTION_SECRET` (32 caractères
au moins), `GESTION_GITHUB_TOKEN` (jeton à grain fin, « Contents: read and
write » sur ce seul dépôt). Sans les deux premières, `/gestion/` répond 503.
Photos et PDF demandent la liaison R2 `PHOTOS` (déjà là pour Marbella) ;
sans elle, leur dépôt répond 503.

**Alix sur WhatsApp.** Grégory (et Julien) écrivent au +1 650 710 7070, le
numéro d'Alix V1, le support de MEGGA (portefeuille Meta « Megga »). Alix
reconnaît leur numéro et, au lieu du support, gère leurs annonces : chercher,
modifier, créer (après récapitulatif), retirer (seulement après un oui, au
message suivant), ranger les photos et les PDF qu'ils envoient, et faire la
fiche PDF d'une annonce (voir plus bas).

Tout le code de Four Seasons est **dans ce dépôt**, dossier `alix/` : un
Worker à part, `fourseasons-alix` (sans adresse publique). Meta n'envoie les
messages du numéro qu'à une seule adresse, le Worker `megga-whatsapp` du
dépôt `megga/megga-erp` : celui-ci ne fait qu'aiguiller ici, par une liaison
de service, les messages des numéros de Four Seasons, corps et signature de
Meta compris. `fourseasons-alix` revérifie la signature, tient une
conversation par numéro (un agent du Cloudflare Agents SDK, c'est-à-dire un
Durable Object avec sa base SQL et ses tâches planifiées ; Claude Sonnet 5.5,
DeepSeek en secours, Whisper pour les vocaux)
et répond lui-même. À un vocal, Alix répond par un vocal, avec la voix du
support MEGGA (Telnyx, secret `TELNYX_API_KEY`) ; le texte suit si la
réponse porte un lien, un e-mail ou un numéro. Il appelle la gestion avec une clé, au nom du compte de
gestion du numéro, et a donc ses droits.

| Fichier (`alix/`) | Rôle |
|---|---|
| `src/entree.js` | le webhook transmis : signature, tri des numéros ; les demandes du site |
| `src/demandes.js` | les demandes d'information, au courtier du bien |
| `src/gestion.js` | l'appel à `/api/gestion/…`, avec la clé et le compte |
| `src/transfert.js` | le message prêt à transférer à un client |
| `src/photos.js` | l'ordre, la couverture et le retrait des photos |
| `src/conversation.js`, `src/message.js`, `src/joindre.js` | une conversation par numéro (agent du SDK `agents`), ce qu'Alix lit d'un tour |
| `src/annonces.js` | consignes et outils d'Alix, appels à `/api/gestion/…` |
| `src/fiche/` | la fiche PDF (pdf-lib), ses polices et le logo |
| `src/memoire.js` | la mémoire durable : table `souvenirs`, outils retenir, oublier, souvenirs |
| `src/initiative.js` | les rappels demandés (`schedule()` du SDK) et le point demandé |
| `src/recherche.js` | la recherche par critères (`chercher_biens`) |
| `src/marche.js`, `src/veille.js` | le marché : recherche simple ou avancée sur les portails (DeepSeek), lecture d'une annonce, veille demandée |
| `src/videos.js` | les vidéos : reçues, déposées dans R2, inscrites, envoyées en meilleure qualité |
| `src/acces.js` | verrouiller un bien, changer un mot de passe (bien ou site), l'envoyer |
| `src/clients.js` | les recherches des clients (et leur matching), le propriétaire et le partage d'un bien, par la gestion |
| `src/meta.js`, `src/vocal.js`, `src/voix.js`, `src/agent.js` | WhatsApp, vocaux reçus et envoyés, boucle de l'agent (Claude, DeepSeek en secours) |
| `src/humeur.js` | l'humeur d'un vocal, écoutée par Gemini, et comment s'y accorder |
| `src/choix-photos.js` | le choix des photos d'une fiche par Gemini |
| `src/photos-pdf.js` | les photos d'une plaquette PDF (`photos_du_pdf`), relues du PDF au besoin ; le PDF rangé comme document |
| `src/visiteurs/accueil.js` | l'accueil de Greg mot pour mot, le prénom du profil WhatsApp, l'accueil sans doublon |
| `src/redaction.js`, `src/brouillon.js`, `src/garde.js` | la rédaction par Gemini (mots et photos), le brouillon avant création, les garde-fous des textes |
| `src/partenaires/` | les partenaires de Greg : registre, conversation à un seul outil, vitrine, choix et règles de Greg, effet réseau (`reseau.js`) |
| `src/fiche/site.js`, `src/fiche/sansprix.js` | la fiche d'une annonce du site (par slug ou référence) ; la version sans prix |
| `test/` | 327 cas (`npm test` dans `alix/`, le SDK remplacé par `test/bouchons/`), dont la simulation de bout en bout (`simulation.test.js`, 18 cas) |

**L'humeur de Greg dans un vocal** (Julien, 12.11.2026 : « qu'elle s'aligne
avec l'humeur de Greg »). Pendant que Whisper transcrit les mots, Gemini
(`GEMINI_MODELE`, secret `GEMINI_API_KEY`) écoute la voix, sur le même
téléchargement : calme, pressé, fatigué, content, enjoué, contrarié, inquiet
ou neutre, et à quel point (`src/humeur.js`, environ deux centimes pour dix
minutes de vocal). Alix s'y accorde sans jamais la nommer : sa réponse (plus
courte s'il est pressé, plus douce s'il est fatigué ou contrarié, plus vive
s'il est content), sa réplique orale, et sa voix. ElevenLabs lit avec Eleven
v4 (`ELEVENLABS_MODELE`), qui joue des indications de jeu entre crochets
(`[softly]`, `[cheerfully]`, `[calmly]`…, une au plus, une courte liste
permise ; `ELEVENLABS_BALISES` « oui ») ; Telnyx, en secours, ne les reçoit
jamais. Seulement pour Greg et Julien, jamais pour les partenaires ; rien de
retenu en mémoire durable. Sans la clé, ou si Gemini tarde (8 secondes),
Alix répond comme avant. Retour à la voix d'avant : `ELEVENLABS_MODELE`
« eleven_multilingual_v2 » et `ELEVENLABS_BALISES` vide.

**Alix à l'oral** (Julien, 12.11.2026 : « elle s'arrête, elle reprend, comme
un robot »). La réplique orale (`src/oral.js`) parle comme une vraie personne
au téléphone : des phrases complètes de longueur variée, reliées par les mots
de la conversation, d'un seul paragraphe, sans énumération sèche (trois
éléments au plus, dans une phrase), une seule question à la fin. Une règle par
situation : réponse brève, confirmation à demander, réponse longue (l'essentiel
à l'oral, puis le détail par écrit proposé en une question), demande hors de son métier (dire simplement
qu'elle ne peut pas, jamais la liste de ce qu'elle sait faire), erreur,
salutation, chiffres et dates en toutes lettres, références, liens, e-mails et
numéros jamais lus. En anglais, les mêmes règles avec leurs mots (and, so,
actually, by the way ; « four point two million francs », « Thursday the
nineteenth at nine a.m. » ; « want me to send you the full details in writing? »).
La voix reçoit un texte d'un seul tenant : pour Eleven, un
retour à la ligne fait un long temps et des points de suspension une pause
qui traîne. Réglages explicites : stabilité 0,5 (`ELEVENLABS_STABILITE`, le
naturel), vitesse 1 (`ELEVENLABS_VITESSE`, de 0,7 à 1,2). À un vocal, un vocal seul
(Julien, 12.11.2026) : le texte ne suit que s'il porte ce qui se copie ou se
clique (lien, e-mail, numéro, référence ; `aEcrire`, `src/voix.js`), si la
personne demande l'écrit (« envoie-le par écrit »), ou si elle dit oui au
vocal qui le proposait.

**La présentation à l'écrit** (Julien, 12.11.2026 : « bien présenté, bien
harmonisé, surtout si c'est long »). Une réponse courte tient en une ou deux
phrases. Une réponse longue est aérée et régulière : une phrase d'introduction,
des blocs courts séparés par une ligne vide, une liste à un élément par ligne
(« - »), chaque bien construit de la même façon (titre en gras, commune, prix
et chiffres clés dans le même ordre), au plus une phrase ou une question pour
finir ; montants toujours écrits de même (CHF 4’200’000). Le gras de WhatsApp
prend une seule étoile : `pourWhatsApp` (`src/typographie.js`) corrige un
« **gras** », un titre « # » ou une puce « • » avant l'envoi.

**Les réactions** (Julien, 12.11.2026). Quand un tour dépasse 8 secondes (une
rédaction, une fiche, une recherche), Alix pose 👀 sur le message de Greg,
et le retire quand la réponse est partie. De temps en temps, pas tout le
temps, elle réagit comme une collègue : 🎉 pour une vente ou un mandat, ❤️ ou
🙏 pour un merci appuyé, 😂 pour une blague, 😮 pour une surprise, 💪 pour un
coup dur, 👍 pour un accord enthousiaste. Gemini en juge (`src/reaction.js`),
d'après ses mots et, pour un vocal, l'humeur de sa voix, pendant que Claude
répond ; jamais pour une demande ordinaire, et au moins trois tours entre
deux réactions. Seulement pour Greg et Julien. `REACTIONS` vide : aucune.

**Les cartes des biens** (Julien, 12.11.2026). Quand Greg demande ses biens
ou qu'une recherche pour un client en trouve plusieurs, Alix les envoie en
carrousel (`montrer_biens`, `src/carrousel.js`) : une carte par bien, dix au
plus, avec la photo de couverture (la vignette du portefeuille), le titre, la
commune, le prix, les chambres et la surface, et un bouton « Voir la fiche ».
Libre dans les 24 heures de WhatsApp, sans modèle. Meta va chercher chaque
photo par un lien signé du site (`/images/<fichier>?jeton=`, une heure, ce
seul fichier, genre « photo » ; `_worker.js`), comme les vidéos. Ni dans une
réponse vocale (sauf l'écrit demandé), ni pour un seul bien, ni pour les
partenaires.

**Le formulaire « Nouvelle annonce »** (un WhatsApp Flow, Julien,
12.11.2026). Au lieu de dicter, Greg remplit dans WhatsApp la commune (liste
des communes du site, ou « Autre »), le type, vente ou location, le prix et la
devise (et la période d'un loyer), l'adresse affichée, les surfaces, pièces,
chambres, salles de bains, places de parc, et quelques mots sur le bien. Alix
le lui envoie (`formulaire_annonce`) quand il veut créer une annonce ; à
l'envoi, les champs reviennent (`nfm_reply`) et Alix prépare le brouillon
comme pour une annonce dictée, la création restant à son oui
(`src/formulaire.js`). Le Flow est fabriqué d'après les communes et les types
du site et publié par `node scripts/alix-flow-annonce.mjs --publier` (avec
`META_TOKEN`), ou collé dans WhatsApp Manager (Flows) depuis
`node scripts/alix-flow-annonce.mjs` ; son identifiant va dans `FLOW_ANNONCE`
(`alix/wrangler.jsonc`). Vide : pas de formulaire. Une commune nouvelle : le
republier.

**La mémoire.** Alix retient ce que la personne lui dit ou confirme et qui
servira plus tard (un client et ses critères, une préférence, une affaire en
cours), dans une table SQL de la conversation : une mémoire par numéro, qui ne
s'efface que sur demande (« oublie M. Smith »), au contraire de l'historique,
effacé après 12 heures. Les souvenirs utiles lui sont rappelés à chaque
message (tous, tant qu'il y en a moins de 40). Chaque souvenir garde son sens
(Workers AI, `@cf/baai/bge-m3`, multilingue) : « le britannique au bord du
Léman » retrouve « M. Smith, anglais, vue lac ». Jamais de mot de passe.

**Rappels et point, seulement à la demande.** « Rappelle-moi jeudi de
relancer M. X » : Alix planifie le rappel (`schedule()` du SDK) et l'envoie à
l'heure dite. WhatsApp n'accepte un message libre que dans les 24 heures qui
suivent le dernier message de la personne : au-delà, le rappel part par le
modèle Meta `MODELE_RAPPEL` s'il est réglé et approuvé, sinon il attend son
prochain message et part avant la réponse. « Fais-moi le point » : demandes
du site des 7 derniers jours, ses annonces sans photo ou masquées, affaires en
cours et clients en mémoire, rappels prévus. Jamais de point automatique.

**Le marché, au-delà du site.** « J'ai un client qui cherche ça, regarde sur
le marché » (Greg, 12.11.2026) : Alix cherche d'abord dans nos biens
(`chercher_biens`), puis sur les portails (`chercher_marche`), par la recherche
web de DeepSeek (`/v1/tools/search`, même clé, 0,75 $ les 1 000). En mode
simple (par défaut), les grands portails de la région en une ou deux
requêtes ; en mode avancé (demandé, ou choisi par Alix quand la simple ne
donne rien), une requête par portail et la lecture des cinq meilleures
annonces (`/v1/tools/fetch`). Régions : Suisse, prestige international,
Espagne (Marbella), France voisine, Dubaï ; ou les sites que Greg nomme.
Les résultats arrivent à DeepSeek numérotés et sans leurs liens (les
accueils et les listes écartés) ; il choisit, et `montrer_annonces` ouvre
chaque annonce choisie (encore en ligne ? prix, pièces, surface) puis
l'envoie dans sa propre carte, avec son lien exact et l'aperçu de WhatsApp.
Alix n'écrit jamais un lien elle-même. `lire_annonce_marche` lit une
annonce de la dernière recherche, par son numéro. Ce n'est pas le portail en direct : une annonce toute récente peut
manquer. S'il n'y a rien, Alix le dit, et Greg passe par ses contacts
off-market. Sur demande seulement, une veille (`surveiller_marche`) relance
la recherche chaque jour ou chaque semaine (4 semaines par défaut, 12 au
plus) et n'envoie que les nouvelles annonces, triées par DeepSeek, en cartes ; hors des
24 heures, le modèle `fsp_rappel` les annonce. « J'ai un client qui vend
ça » : `clients_pour_bien` retrouve les acheteurs retenus en mémoire.

**Les vidéos.** Greg envoie une vidéo pour un bien : envoyée comme vidéo,
WhatsApp la compresse ; comme document, elle garde sa qualité d'origine,
jusqu'à 100 Mo (Alix le lui rappelle). `ajouter_video` la fait passer en
flux de Meta au bucket R2 du site (liaison `FICHIERS` d'Alix, sous
`videos/<fichier>`), sans la lire en mémoire, puis la gestion l'inscrit
(`POST /api/gestion/annonces/<slug>/videos`, `gestion/videos.mjs`) ; un lien
YouTube, Vimeo ou de visite virtuelle s'inscrit de même. Sur la fiche, les
vidéos ouvrent la galerie, chacune sur toute sa largeur : son image et un
seul bouton rond au centre (`tuile_video`). Elles s'ouvrent avec les photos
dans notre visionneuse (`js/myproperties-site.js`, aucun moteur du gabarit) :
fond d'encre plein, la photo ou la vidéo, une croix et deux flèches fines,
glissé au doigt sur téléphone ; une vidéo s'y lit sans barre de commandes,
un toucher la met en pause. Le worker sert `/videos/<fichier>` par
morceaux, derrière les mêmes portes. `envoyer_video` les envoie dans la
meilleure qualité : WhatsApp va chercher le fichier par un lien temporaire
signé (`?jeton=`, une heure, `GESTION_ALIX_CLE`), en vidéo s'il s'agit d'une
MP4 de 16 Mo au plus, sinon en document, le fichier d'origine, jusqu'à
100 Mo ; au-delà, le lien de la fiche.

**Les mots de passe sur WhatsApp.** « Mets la villa de Cologny sous mot de
passe », « change-le », « enlève le mot de passe », « change celui du site » :
Alix prépare le geste et attend un oui au message suivant (`confirmer_action`).
Au oui, elle crée le mot de passe (deux mots et quatre chiffres, comme
« Saphir-Rive-4821 », ou celui que la personne a dicté), l'enregistre par la
gestion (`PUT /api/gestion/annonces/<slug>/acces`, `PUT /api/gestion/acces/site`)
avec les droits du compte (celui du site : administrateur seulement), puis
l'envoie seul dans la conversation, prêt à copier. DeepSeek ne le voit pas.
`envoyer_mot_de_passe` renvoie celui d'un bien verrouillé ; Alix ne relit
jamais celui du site, elle le change.

**Chercher un bien pour un client.** « Qu'est-ce que j'ai à Cologny, 5 chambres,
jusqu'à 9 millions, avec piscine ? » : `chercher_biens` filtre le résumé de la
gestion (`GET /api/gestion/resume`, qui donne prix, chambres, pièces, surface,
terrain et équipements en nombres) par budget, transaction, chambres,
surfaces, communes, types, équipements et mots. Un bien à prix sur demande
vient après, signalé ; les masqués jamais. Le point s'en sert pour les
clients en mémoire.

**Les recherches des clients, le propriétaire et le partage, sur WhatsApp**
(Greg, 15.11.2026). Alix fait ce que fait la gestion (`src/clients.js`, par
`/api/gestion/clients` et `/api/gestion/annonces/<slug>/prive`) :
`recherche_client` (noter ou modifier une recherche), `lister_recherches_clients`,
`biens_pour_recherche` (le matching, prix compris), `supprimer_recherche_client`,
`lire_bien_prive` (propriétaire, partage, recherches qu'un bien sert),
`proprietaire_bien` et `partage_bien`. Rien n'est gardé chez Alix : la
gestion range tout, chiffré. Ces outils n'existent que dans la conversation de
Greg et de Julien, jamais dans celle d'un partenaire ou d'un visiteur, et leurs
réponses ne vont dans aucun message pour un client, un partenaire ou un
visiteur. Les journaux du Worker masquent téléphones, e-mails, adresses et
contacts. Les recherches gardées des partenaires (`recherches_partenaires`) et
les clients en mémoire (`clients_pour_bien`) restent à part.

**La fiche PDF.** « Tu peux me faire une annonce en PDF ? » : Alix propose
une annonce du site ou les photos et la description envoyées dans la
conversation, demande la version (à nos couleurs : logo et coordonnées du
courtier ; ou anonyme : rien de l'agence, métadonnées comprises) et la langue,
puis envoie le PDF. Les PDF qu'Alix joint à une annonce vont sur le site, comme
avant. Dans la gestion, le panneau Documents d'un bien (Greg, 10.12.2026)
prend tous les fichiers (PDF, photos, vidéos jusqu'à 30 Mo, Word, Excel,
PowerPoint ; le type se reconnaît aux octets, HTML et SVG refusés) et les range
en « Sur le site » (`annonce.documents`, R2 `documents/`, liés sur la page du
bien) et « Interne » (R2 `interne/<slug>/`, jamais servi par les sites, liste
dans le coffre chiffré `acces/clients.json`, `biens[slug].pieces`, aucun
commit). Un fichier ajouté arrive en interne ; « Mettre sur le site » le publie
(sauf une vidéo), « Retirer du site » l'y ramène, et l'objet public est effacé.
Routes : `gestion/pieces.mjs`. Alix ne voit pas les pièces internes. Dans la gestion, « Télécharger le PDF » sous le titre d'un
bien donne la fiche anonyme (Greg, vocal du 10.12.2026) ; le panneau Documents
propose les deux versions. Mise en page du modèle « Refonte design My Properties » des
fiches de Grégory (A4 ; couverture photo, titre, quatre chiffres clés, prix ;
texte ; détails et équipements ; photos deux par page). Titres, chiffres, prix
(en italique) et contact en Instrument Serif, texte en Poppins. Pour une
annonce du site, les mots viennent de `/api/gestion/annonces/<slug>/fiche`
(`gestion/fiche.mjs`, avec les traductions du site) ; un mandat off-market
n'y donne que sa commune. Les photos de la fiche sont choisies par Gemini
(`src/choix-photos.js`, 12.11.2026) : parmi les vingt premières, la plus belle
vue d'ensemble en couverture, puis les plus belles dans l'ordre d'une visite,
sans photo floue, sombre, en double, ni plan ; l'ordre du site (ou celui de
Greg) seulement s'il a choisi lui-même (`garder_ordre`).

**Le modèle de la conversation.** Alix parle avec Claude Sonnet 5.5
(`MODELE_CONVERSATION`, secret `ANTHROPIC_API_KEY`, effort `CLAUDE_EFFORT`
« medium »), choisi par Julien le 12.11.2026 après un essai sur 18 cas de la
simulation, sur la vraie donnée : 17 réussis, comme Claude Haiku 5.5, mais un
meilleur respect des consignes, environ 5 secondes par message, de l'ordre de
30 à 70 $ par mois. DeepSeek reste derrière (Julien : « ne supprime pas
DeepSeek, en cas où ») : si Claude échoue (panne, délai, refus), DeepSeek
(`MODELE`, `deepseek-v4-pro`, sans réflexion) reprend le tour là où il en est.
Retour à DeepSeek seul : `MODELE_CONVERSATION` vide. L'oral, les réponses aux
visiteurs, le tri de la veille et la recherche sur le marché restent chez
DeepSeek ; Gemini écrit les annonces, choisit les photos et écoute les vocaux.
L'historique garde la forme de DeepSeek, traduit pour Claude à chaque appel
(`src/agent.js`) ; la réflexion de Claude y est gardée et lui est renvoyée
telle quelle. Les clés d'Anthropic sont sur le compte MEGGA de la console
Claude : recharge automatique à régler, sans quoi les appels s'arrêtent au
solde épuisé, et Alix passe sur DeepSeek.

**L'annonce dictée, et sa rédaction.** Grégory envoie les photos et décrit
le bien, par écrit ou dans un message vocal (transcrit par Whisper) : Alix en
tire les faits, ne demande que ce qui manque parmi l'obligatoire (commune,
type, vente ou location, prix, adresse), puis prépare un **brouillon**
(`preparer_annonce`). Les textes (titre, accroche, description, en français et
en anglais) sont rédigés par Gemini (`src/redaction.js`), qui lit ce que Greg
a dit et regarde ses photos (six au plus) : seulement les faits dits et ce qui
se voit, jamais un chiffre, un nom ou une consigne. Alix montre le brouillon ;
ce n'est qu'au message suivant, à son oui, que `creer_annonce` crée l'annonce
et range les photos (le code l'impose, comme pour masquer ou supprimer). Une
correction (« mets plutôt comme titre … ») refait le brouillon ; « réécris la
description » refait les textes. Une annonce déjà en ligne mal écrite se
réécrit de même (`reecrire_annonce`, d'après ses faits et ses photos, puis
`confirmer_action` au oui). La fiche PDF d'un bien hors du site, sans titre ni
description dictés, est rédigée par la même rédactrice.

**Les garde-fous** (`src/garde.js`), depuis le 12.11.2026 où une annonce est
partie en ligne sous le titre « Annières, Greg, Julien » (DeepSeek, sans titre
dicté, avait assemblé ce qu'il avait sous la main) : un titre, une accroche ou
une description qui nomme quelqu'un de l'équipe (Greg, Grégory, Lyonnet,
Julien, Alix), un titre qui n'est qu'une liste de mots ou trop court, ou un
texte qui parle à Alix (PDF, WhatsApp, fiche) est refusé, à la création, à la
modification et dans une fiche : Alix réécrit ou demande. Les journaux du
Worker gardent ce qu'Alix envoie à chaque outil (raccourci, jamais un mot de
passe).

**La plaquette PDF** (Greg, 15.11.2026, avec « 6003 Plaquette de vente.pdf »,
15 pages, 17,8 Mo : « tu as les photos dans le pdf que je t'ai envoyé »). Alix
sort elle-même les photos d'un PDF reçu (`photos_du_pdf`,
`alix/src/photos-pdf.js`), dans le Worker, sans service de plus : les JPEG du
fichier octet pour octet, les images Flate RVB refaites en PNG ; ni les petites
images (moins de 500 pixels de côté), ni les bandeaux, ni les images en niveaux
de gris (les plans), ni les doublons ; les trente plus grandes, dans l'ordre du
fichier. Puis les plus belles, la couverture d'abord, choisies par Gemini comme
pour une fiche (`choix-photos.js`), et lues (`lecture-photos.js`). Elles
deviennent des médias de la conversation comme les photos envoyées ; elles
gardent l'identifiant du PDF chez Meta et leur place dans le fichier, et se
relisent du PDF quand il le faut (`octetsMedia`) : rien n'est stocké en plus.
`preparer_annonce` reçoit ces médias et le PDF (`pdf`) ; à la création, le PDF
est rangé sur la fiche comme document (« Plaquette » / « Brochure »). Alix ne
redemande pas les photos d'un PDF qui en contient. Un PDF va jusqu'à 30 Mo,
comme dans la gestion (il était refusé au-delà de 15 Mo). Un PDF de 17 Mo se lit
en quelques millisecondes. Non lus : JPEG 2000, images CMJN compressées en
Flate, images en couleurs indexées.

**Les photos sur WhatsApp.** `voir_annonce` les numérote (1 = la couverture) ;
« mets la troisième en couverture » (`couverture_photo`), « remets-les dans
cet ordre » (`ordonner_photos`, tous les numéros), « supprime la dernière »
(`retirer_photos`, jamais toutes : une annonce se retire par
`supprimer_annonce`).

**Le message prêt à transférer.** « Envoie la villa de Cologny à un client » :
Alix envoie dans la conversation un message à faire suivre tel quel (titre,
adresse, chiffres clés, prix, lien de la fiche dans la langue du client et,
pour un bien privé, son mot de passe, lu par
`GET /api/gestion/annonces/<slug>/acces`), puis la fiche PDF. Le mot de passe
ne passe que dans ce message, jamais par DeepSeek. Le lien d'un bien public
demande aussi le mot de passe du site, qu'Alix ne connaît pas : elle le
rappelle.

**Les demandes d'information.** Une demande laissée sur une fiche est rangée
dans R2 puis transmise à Alix (`gestion/demandes.mjs` → liaison de service
`ALIX` du projet Pages → `/demande` de `fourseasons-alix`, avec
`GESTION_ALIX_CLE`). Alix l'envoie au courtier du bien si son numéro (fiche
du courtier) est dans `ANNONCES_COMPTES`, sinon aux courtiers joignables
(aujourd'hui Grégory, pour les biens de Léa et de Camille) ; Julien, qui
n'est pas courtier, ne les reçoit pas. Deux messages : la demande (bien,
nom, e-mail, téléphone, et un lien `wa.me` qui ouvre la conversation avec le
visiteur, la réponse déjà écrite), puis la réponse seule, à transférer ou à
copier dans un e-mail. La réponse est rédigée par DeepSeek dans la langue du
visiteur, sans rien affirmer du bien au-delà de son titre et de sa commune ;
une réponse type la remplace s'il ne répond pas.

C'est Alix qui écrit en premier : WhatsApp n'accepte un message libre que
dans les 24 heures qui suivent le dernier message du courtier. Au-delà, il
faut un modèle approuvé par Meta, catégorie « utilitaire »
(`MODELE_DEMANDE` dans `alix/wrangler.jsonc`), soumis à Meta le 12.11.2026 :

- nom `fsp_demande_information`, langue `fr` ;
- corps : « Nouvelle demande d'information sur {{1}}. » puis, chacune sur sa
  ligne, « Nom : {{2}} », « E-mail : {{3}} », « Téléphone : {{4}} », puis
  « Votre réponse est prête : touchez le bouton pour la recevoir. » ;
- exemples : « « Villa avec vue », Cologny », « Jeanne Martin »,
  « jeanne@exemple.ch », « +41 79 123 45 67 » ;
- un bouton de réponse rapide, « Voir la réponse ».

Le bouton rouvre la conversation, et la réponse part. Sans modèle, ou tant
que Meta refuse de l'envoyer (en revue, rejeté), la demande attend le
prochain message du courtier, quel qu'il soit.

**Les partenaires de Greg** (demande de Greg, plan validé par Julien le
12.11.2026). Des agences et des indépendants de confiance écrivent à Alix
« j'ai un client qui cherche ça, vous avez ? ». Greg les ajoute et les retire
sur WhatsApp (« ajoute Marc Dupont, agence X, +41… », « retire Marc »), dans
un registre propre à Alix (un agent `Partenaires`, liaison `PARTENAIRES`).

- **Trois sortes de numéros**, sur un numéro dédié à Four Seasons
  (`NUMERO_DEDIE` « oui ») : Greg et Julien (`ANNONCES_COMPTES`, tous les
  droits) ; les partenaires, qui ont leur propre conversation (classe
  `ConversationPartenaire`, liaison `CONVERSATIONS_PARTENAIRES`) avec leurs
  consignes et un seul outil, `chercher_biens`, qui ne lit que la vitrine de
  la gestion. Aucun outil de Greg n'y existe : un nom d'outil demandé par
  DeepSeek, même manipulé, n'y trouve que « outil inconnu ». Les inconnus
  reçoivent un refus poli, une fois par jour. 30 messages par jour et par
  partenaire.
- **Jamais de prix** pour un partenaire, ni d'adresse, de lien ou de titre :
  Alix ne les a pas (la vitrine les filtre côté serveur, voir §8). L'off-market
  en est, signalé off-market. Réponse type : « Oui, on a un bien qui
  correspond plus ou moins à la recherche », avec sa référence.
- **Greg prévenu de chaque demande** : une liste à toucher par bien (trois au
  plus) : fiche partenaire (PDF anonyme et sans prix : ni logo, ni
  coordonnées, ni aucun montant, jusque dans le texte et les détails),
  fiche normale, quelques lignes (type, commune, surfaces, chambres, atouts),
  rien. Le choix revient par l'identifiant de la ligne, exécuté sans
  DeepSeek, une seule fois ; Greg peut aussi le dire en mots
  (`repondre_partenaire`). Avant tout envoi, Alix vérifie que le partenaire
  l'est encore et que le bien est toujours en ligne. Une recherche sans
  résultat, ou une référence inconnue, est seulement signalée à Greg.
- **Parcours A** : Greg donne une référence (« envoie-moi la fiche
  partenaire de G8LR-2DW8 ») ; `fiche_pdf` la retrouve et lui envoie la
  fiche, qu'il fait suivre.
- **Les 24 heures de WhatsApp**, de chaque côté : hors de la fenêtre de Greg,
  la demande part par le modèle `MODELE_ACCORD_PARTENAIRE` (son bouton fait
  venir la liste), sinon au prochain message de Greg ; hors de celle du
  partenaire, ce que Greg accorde part par le modèle
  `MODELE_REPONSE_PARTENAIRE` (son bouton fait partir l'envoi), sinon au
  prochain message du partenaire. Les deux modèles, soumis à Meta le
  12.11.2026 à la demande de Julien, sur le compte WhatsApp « Megga »
  (celui du numéro actuel et des autres modèles `fsp_`), catégorie
  « utilitaire », langue `fr`, et nommés dans `alix/wrangler.jsonc` ; tant
  que Meta refuse de les envoyer (en revue, rejetés), ce qui ne peut partir
  attend le prochain message :
  - `fsp_accord_partenaire` (id 1524792499485098) : « Bonjour Greg, {{1}}
    cherche un bien pour un client. Références qui correspondent plus ou
    moins : {{2}}. Que puis-je lui transmettre ? » ; exemples « Marc Dupont
    (Riviera Immobilier) », « G8LR-2DW8 » ; un bouton de réponse rapide,
    « Choisir ».
  - `fsp_reponse_partenaire` (id 1564032982155756) : « Bonjour, Greg a
    répondu à votre demande : la référence {{1}}. Touchez le bouton pour
    recevoir le dossier. » ; exemple « G8LR-2DW8 » ; un bouton de réponse
    rapide, « Recevoir le dossier ». La formulation du plan (« Greg vous a
    répondu ») plutôt que « Greg a du nouveau pour vous », trop proche d'un
    message marketing pour Meta ; elle vaut aussi pour un bien nouveau, qui
    répond à la recherche du client (phase 2).

  Si le numéro dédié est rattaché à un autre compte WhatsApp que « Megga »,
  les deux modèles sont à recréer sur ce compte.
- **« Qui a fait Alix ? »** : elle renvoie vers Greg, sans nommer
  d'entreprise ni de technologie.

**Phase 2 : les recherches gardées et les règles par partenaire** (Julien,
12.11.2026 : « Alix garde les demandes des partenaires ; quand Greg rentre un
bien, elle lui dit : Marc et Sophie avaient un client pour ça », et « des
règles par partenaire, pour ne pas solliciter Greg à chaque fois »).

- **Les recherches gardées.** Chaque recherche d'un partenaire assez précise
  (deux critères au moins parmi le type, les communes, le budget, les
  chambres et la surface) est gardée trois mois après la dernière fois
  qu'elle a été faite ; la même, refaite, est rafraîchie. Pas de prix d'un
  bien : seulement les critères du client.
- **L'effet réseau.** Quand un bien entre en ligne (sa première photo, depuis
  la gestion ou par Alix), le site le signale ; le registre cherche aussitôt
  (tâche du SDK) quelles recherches gardées il sert, par la gestion. Pour
  chaque partenaire concerné, Greg reçoit la liste habituelle à toucher :
  « Marc Dupont avait un client pour ça : la référence …, qui vient d'entrer
  en ligne. Sa recherche du 12 novembre : … ». Ce qu'il accorde part au
  partenaire avec la raison (« un nouveau bien de Greg répond à la recherche
  de votre client »). Un bien déjà proposé à un partenaire ce mois-ci ne lui
  est pas reproposé ; une photo de plus ne le signale pas de nouveau.
- **Les règles par partenaire.** « Pour Marc, toujours la fiche partenaire »
  (ou la fiche normale, quelques lignes, rien) : `regle_partenaire`, l'accord
  de Greg donné d'avance. Les demandes de Marc, et les biens nouveaux pour
  ses recherches, ne sollicitent plus Greg : la règle s'applique à chaque
  bien (trois au plus par recherche, off-market compris), avec les mêmes
  vérifications, et Greg reçoit une note de ce qui est parti (gardée pour son
  prochain message hors des 24 heures). « Pour Marc, demande-moi de
  nouveau » efface la règle.
- **Ce que Greg en voit.** `lister_partenaires` donne les règles ;
  `recherches_partenaires`, les recherches gardées ; `clore_recherche`, quand
  un client a trouvé. Le partenaire sait sa règle et ses recherches gardées
  (Contexte de sa conversation) ; il garde un seul outil.

**Le profil WhatsApp d'Alix** (Greg, 15.11.2026 : sous le nom d'Alix,
« Four Seasons Properties » à la place de « Megga », le reste inchangé). Rien
dans le Worker : le profil professionnel se règle chez Meta. Le script
`scripts/alix-profil-whatsapp.mjs` lit le profil du numéro
(`whatsapp_business_profile`) et montre ce qui changerait
(`META_TOKEN=… node scripts/alix-profil-whatsapp.mjs`) ; avec `--appliquer`, il
remplace « Megga » par « Four Seasons Properties » dans `about` et
`description`, et n'envoie que ces champs. Si « Megga » n'y est pas, il le dit :
la mention vient alors du nom affiché ou du portefeuille Meta, à changer dans
WhatsApp Manager. Pas encore lancé.

**Le numéro dédié.** Tant que `NUMERO_DEDIE` est vide (le numéro est
partagé avec le support MEGGA), rien ne change : seuls Greg et Julien, les
partenaires ne peuvent pas encore écrire, et Greg peut déjà les ajouter. Le
jour où Julien a le numéro : son identifiant dans `META_NUMERO_ID` et
`NUMERO_DEDIE` à « oui » (`alix/wrangler.jsonc`), `META_TOKEN` et
`META_APP_SECRET` s'il est sur un autre compte Meta, les deux modèles des
partenaires recréés sur ce compte s'il n'est pas « Megga », puis le
déploiement. Et les webhooks : si le numéro
est dans l'application Meta de MEGGA, `megga-whatsapp` (dépôt
`megga/megga-erp`, `cloudflare/whatsapp/src/aiguillage.js`) doit faire
suivre à `fourseasons-alix` **tout** webhook de ce `phone_number_id`,
quel que soit l'expéditeur (aujourd'hui, seulement les numéros de
`FOURSEASONS_NUMEROS`) ; si c'est une application à part, son webhook
pointe directement sur `fourseasons-alix`, qui demande alors une adresse
publique (route ou domaine) et la vérification `GET` de Meta
(`hub.challenge`), absentes aujourd'hui.

**Mise en service**, dans l'ordre :

1. Pages `myproperties-preview`, en secret : `GESTION_ALIX_CLE` (32 caractères
   au moins) et `GESTION_ALIX_COMPTES` (les adresses de gestion au nom
   desquelles Alix peut agir, chacune présente dans `GESTION_COMPTES`), puis
   un redéploiement. Sans elles, aucune clé n'ouvre la gestion.
2. `alix/` : `npm install`, les secrets `META_TOKEN`, `META_APP_SECRET`,
   `DEEPSEEK_API_KEY` (les mêmes que ceux de `megga-whatsapp`),
   `ANTHROPIC_API_KEY` (une clé de la console Claude, compte MEGGA),
   `GESTION_ALIX_CLE` (la même clé qu'au 1.) et `ANNONCES_COMPTES`
   (`{"+41…": "adresse de gestion", …}`), puis `npm run deploy`.
3. Pour les demandes d'information : sur le projet Pages
   `myproperties-preview`, la liaison de service `ALIX` vers le Worker
   `fourseasons-alix` (Settings → Bindings), puis un redéploiement ; chez
   Meta, l'approbation du modèle `fsp_demande_information` (soumis, déjà
   nommé dans `MODELE_DEMANDE`).
4. `megga-erp`, `cloudflare/whatsapp` : le secret `FOURSEASONS_NUMEROS` (les
   mêmes numéros, séparés par des virgules) et le déploiement de la branche
   qui ajoute l'aiguillage (liaison `FOURSEASONS` vers `fourseasons-alix`).

Le dossier porte un marqueur `.autonome` : la chaîne ne le touche pas.

## 7. Les prompts des portraits (Nano Banana)

Trois prompts autonomes, à copier tels quels. **L'ordre compte** : Grégory
fixe le fond, la lumière et l'étalonnage ; les deux autres s'y accrochent par
l'image jointe. Générés séparément, les trois portraits ne se ressembleront
pas, et la rangée de cartes le montrera.

À l'export : carré 1:1, 1500 × 1500 px minimum, PNG.

### 6.1 — Grégory Lyonnet (en premier, sans pièce jointe)

```
Hyper realistic LinkedIn-style professional headshot, shot in a photographer's
studio against a plain seamless backdrop. Nothing else in the frame: no room,
no window, no furniture, no props, no visible background objects.

THE PERSON. A man of about fifty-two, turned three-quarters to his right.
Short salt-and-pepper hair, freshly cut, receding very slightly at the
temples. A close-trimmed grey beard. Deep-set blue-grey eyes with clear
crow's feet. Charcoal single-breasted wool suit over an open-collar white
shirt, no tie. Direct, unhurried, faintly amused.

BACKDROP. Plain seamless paper in a soft warm grey. No texture, no pattern.

FRAMING. Square 1:1, framed a little loose. The subject is cut just below the
chest, with a comfortable margin of empty backdrop above the head and on both
sides of the shoulders — the head takes up rather less of the frame than in a
standard headshot, without becoming a distant full-length shot. Hands out of
frame.

POSE. Three-quarter. The body is turned about 30 degrees away from the camera
so the shoulder line runs at an angle across the frame, the near shoulder
slightly lower and forward. The head is rotated back toward the lens, eyes
directly to camera, chin a fraction forward and down. Shoulders not perfectly
level, the subject not perfectly centred — a real person standing, not a pose
held for a catalogue.

LIGHTING. A real three-light portrait setup, gently unbalanced. The frame is
not an even wash.
Key: a Profoto B10 Plus with a 90 cm softbox, 45 degrees to camera left and a
little above eye level, feathered so the light falls away across the far
cheek. It leaves a small soft shadow under the nose and a soft shadow line
along the far jaw.
Fill: one white reflector to camera right, bringing the shadow side up to
about a stop and a half under the key — enough that one side of the face is
visibly darker, never so much that it reads as dramatic or moody.
Kicker: a small gridded strip softbox behind and to camera right at very low
power, just grazing the far cheekbone, the far shoulder and the outer edge of
the hair. Barely noticeable — a thin separation line, not a rim glow.
Background: lit only by spill from the key. The backdrop is a little brighter
behind the shadow side of the face and sinks about a stop darker toward the
opposite corner, with a soft diffuse shoulder shadow low on the paper, its
edge very soft. No dedicated background light, no hard-edged shadow.
Catchlights: one soft rectangle at ten o'clock in each eye, plus a much
fainter second point from the kicker.

CAMERA. Sony Alpha 7R V with a Sony FE 85mm f/1.4 GM, at f/4, 1/160 s,
ISO 100, tripod at the subject's eye level, about 3 m back. Full 61-megapixel
rendering: the weave of the fabric is visible, hairs separate cleanly at the
edge, the near eye is critically sharp while the far ear falls very slightly
soft.

SKIN. Real, unretouched skin — visible pores across the nose and cheeks, fine
lines at the eyes, faint natural asymmetry between the two halves of the face,
one eyebrow marginally higher than the other, a slight sheen on the forehead
where the flash hits. No beauty retouching, no skin smoothing, no sharpening
halo. Teeth natural, not whitened.

HAIR. Clean, freshly washed, healthy, with natural shine and body. Neatly
styled and recently cut. No stray strands across the face, nothing limp or
greasy at the roots, no flyaway hairs.

EXPRESSION. The composed calm of someone a few minutes into the session who
has stopped performing. A closed-lip or barely open smile — never a broad
grin, never a stock-photo laugh.

WARDROBE. Quiet, plain, well-cut clothing in fine wool, silk or cashmere. No
patterns, no visible logos. NO JEWELLERY AT ALL — no earrings, no necklace,
no bracelet, no watch, no rings, no visible piercings.

COLOUR. Neutral, slightly desaturated corporate grade. No orange-and-teal,
no HDR.

AVOID. 3D render, CGI, illustration, plastic skin, over-symmetrical face,
face filling the frame, flat even lighting, ring-light look, evenly lit
background, watermark, text, jewellery, extra fingers, distorted ears.
```

### 6.2 — Camille Mermoud (joindre l'image de Grégory)

Même prompt, avec ces deux blocs à la place des équivalents ci-dessus :

```
Same studio, same backdrop, same three-light setup, same camera, lens, working
distance and framing, same colour grade as the attached photograph. Only the
person changes.

THE PERSON. A woman of about thirty-eight, turned three-quarters to her left.
Dark blonde hair worn down, blow-dried, shoulder-length, clean and glossy with
plenty of body, tucked behind the far ear and clear of the face. Clear, fresh,
well-rested skin with a faint scatter of freckles across the nose. Grey-green
eyes. Almost no makeup. Ivory silk blouse under a taupe wool blazer. Precise,
alert, hard to impress.
```

### 6.3 — Léa Frossard (joindre les deux précédentes)

```
Same studio, same backdrop, same three-light setup, same camera, lens, working
distance and framing, same colour grade as the attached photographs. Only the
person changes.

THE PERSON. A woman of about thirty-two, turned three-quarters to her right.
Chestnut hair to the shoulders in a clean natural wave, glossy and freshly
washed, none of it falling across the face. Freckles across the nose and
cheekbones, warm brown eyes, faint laugh lines, healthy outdoor colouring.
Deep-green fine-knit cashmere turtleneck. Warm, open, direct eye contact.
```

### Réglages si le rendu dérive

| Symptôme | Ligne à bouger |
|---|---|
| Cadrage trop serré | `about 3 m back` → `3.5 m` |
| Cadrage trop large | `about 3 m back` → `2.5 m` |
| Contre-jour trop visible | `at very low power` → `at the lowest usable power, almost off` |
| Côté ombre trop lourd | `a stop and a half` → `one stop` |
| Fond trop présent | `at f/4` → `at f/2.8` |

Le portrait de Grégory déjà généré est plus serré que ne le dit le bloc
`FRAMING` — c'est la ligne « same framing as the attached photograph » qui
fera loi pour les deux suivantes, pas le texte.
