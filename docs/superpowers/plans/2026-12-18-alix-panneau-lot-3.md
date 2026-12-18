# Alix en panneau, lot 3 : « À traiter » et ses boucles. Plan de tâches

> Pour les agents qui exécutent : chaque tâche part à un agent `megga-*` (une à la fois, Mac 16 Go), la session vérifie, teste et commite. Cases à cocher (`- [ ]`) pour le suivi.

**But :** au-dessus du fil, le bandeau « À traiter » réunit ce qui attend le compte connecté. Chaque ligne se ferme par un geste qui écrit une vraie donnée et qu'Alix note dans le fil. Une relance due disparaît du bandeau après « Oui », la fiche du client porte la date du jour, et le nombre du bandeau suit. Le compte de Greg et Alix sur WhatsApp ne voient rien de changé.

**Dépôts :** `fourseasonsproperties` (branche `claude/alix-panneau-lot-3-0ab266`, partie de celle du lot 2 ; `origin/main` y sera fusionnée quand #257 le sera) et `megga-agents` (worktree `/Users/megga/megga-agents-lot3`, branche `claude/alix-panneau-lot-3`, depuis `origin/main` 6d8f2de3, qui contient #636).

**Spec :** `2026-12-18-alix-panneau-gestion.md` (« Mise en service », « Règles communes », « Lot 3 »), les plans des lots 1 et 2, la maquette « Alix dans la gestion » (planche `Main`, classes `ax-taches*`, `ax-tache-*`, `ax-oui-non`, `ax-num-plus` ; notes « essai » et « textes »).

## Ce qui existe, mesuré le 18.12.2026

- Relances : le suivi d'une recherche est `{statut, dernierContact, relance}` (`gestion/clients.mjs:259`, dates `AAAA-MM-JJ`). Contacts appelle « À relancer » une relance dans les sept jours ou passée, sur un contact ni conclu ni suspendu (`app/socle.js:165`). Le client n'a ni civilité ni genre.
- Match : le compte du menu est `nbATraiterMatch()` (`app/match.js:28`), calculé dans le navigateur sur `GET /clients/correspondances` : les biens qui ont une paire ni écartée ni déjà envoyée, recherche active ou en attente. `gestion/compteurs.mjs`, cité par le plan d'ensemble, compte les accès nominatifs et n'a rien à voir avec Match.
- Fiches en brouillon : `GET /fiches` rend `brouillon` par fiche (`actions.mjs:605`, décision du 17.12.2026).
- Demandes du site : rangées dans R2 sous `demandes/<jour>/<horodatage>-<hasard>.json`, `{nom, email, telephone, chemin, langue, recue}`, sans état « traitée » (`gestion/demandes.mjs`).
- Visiteurs : `GET /site/journal` rend par personne `{personne, nom (nom WhatsApp), role, dernier, messages, en_attente}` (`packs/immobilier/visiteurs.py:635`). Les « contacts » de la gestion sont les recherches (clients) et les partenaires (`app/vues.js:2`).
- Les visiteurs WhatsApp qui attendent un appel n'ont aucune marque dans le socle : rien ne les distingue d'un autre visiteur.
- Les rappels (mesure par un test jetable sur le noyau, megga-agents 6d8f2de3) : depuis le panneau, `rappeler` marche, parce que le tour tourne au nom du numéro de la personne gestionnaire (`SITE_COMPTES`), pas d'une personne `api:`. Le rappel est rangé pour ce numéro. À l'heure dite, `envoyer_rappels_echus` l'envoie sur WhatsApp : en texte libre si la personne a écrit sur WhatsApp dans les 24 heures, sinon par le modèle Meta `fsp_agent_greg_rappel` (`clients/four-seasons-properties.yaml:173`). Un message du panneau n'ouvre pas la fenêtre de 24 heures. Le rappel envoyé entre au fil sous le genre `rappel` ou `modele`, que `GET /site/conversation` ne rend pas (`GENRES_DU_PANNEAU = ("texte", "vocal")`) : le panneau ne le voit pas. L'heure d'un rappel sans heure dite est 9 h (`rappels.heure: 09:00`), la maquette dit 8 h. Pendant le chantier, le compte de Julien est relié à son numéro : ses rappels du panneau arrivent sur son WhatsApp.
- `recherche_client` n'envoie ni `suivi` ni rien d'autre que `client`, `criteres`, `notes` (`packs/immobilier/annonces.py:3065`). `envoyer_a_un_contact` n'écrit rien dans la gestion, et le chemin `/clients/recherches/<id>/envois` n'est pas dans ceux qu'Alix peut appeler (`packs/immobilier/gestion.py`, `CHEMIN`).
- Les routes `/alix/a-traiter` et `/alix/a-traiter/<id>` sont déjà dans le module `alix-panneau` (`gestion/modules.mjs:117`) : hors liste, 404.

## Décisions de ce plan (écarts validés par Julien le 18.12.2026, « Oui, tous »)

1. **Les lignes se composent dans la gestion**, à chaque `GET /alix/a-traiter`, depuis les données elles-mêmes. Ce qui n'a pas d'état ailleurs (une demande traitée, un brouillon dit terminé, un rappel fait, un report à demain) va dans une table D1 `alix_traites`. Une relance faite s'écrit dans la recherche du client, et c'est elle qui sort la ligne.
2. **« Attend un appel » vient des demandes du site.** Les visiteurs WhatsApp qui attendent un appel n'ont pas de marque dans le socle ; leur en donner une demande un outil ou une consigne d'Alix, donc le lot 5, derrière le réglage du client.
3. **Pas de nombre sur le bouton Alix.** La maquette n'en a pas : « plus de pastille rouge », le bouton passe en sable (`ax-nonlu`) et se lit « Alix, nouveau message ». Le nombre est celui de « › À traiter N ». « Le compteur du bouton suit » se lit donc : le nombre du bandeau baisse, et le bouton quitte le sable quand il ne reste rien.
4. **« Relancé ? » pour tout le monde.** Le client n'a ni civilité ni genre ; « Relancée ? » demanderait un champ neuf dans la fiche client, que Greg verrait. À ajouter plus tard, ou à deviner du prénom (refusé ici).
5. **« Oui » vide la date de relance** et pose le dernier contact au jour (Genève). « Plus tard » met la relance au lendemain.
6. **Les traces dans le fil** : une route neuve du socle, `POST /site/conversation/trace {texte}` (compte signé, comme `/site/conversation`), ajoute au fil un message d'Alix sans tour et sans WhatsApp. La gestion n'y envoie que les phrases validées de la note « textes ».
7. **Match sans trace.** « Plus aucun bien à rapprocher dans Match. » demanderait de garder le dernier compte vu ; la ligne disparaît simplement à zéro.
8. **« Visite fixée ? » puis « Oui »** ferme la ligne et Alix écrit « Quel jour et à quelle heure, la visite de … ? » dans le fil ; la réponse de Greg passe par un tour normal. Noter la visite elle-même reste à Alix (consignes du lot 5).
9. **« Ajouter aux contacts »** crée une recherche `{client: {nom, telephone}}` sans critères, comme `recherche_client` d'Alix le fait déjà. Un visiteur « sans nom » est un visiteur du journal des sept derniers jours dont le numéro n'est dans aucune recherche ni aucun partenaire.
10. **Les deux trous d'outils** se comblent derrière `gestion.panneau` (champ neuf de `noyau/config.py`, faux par défaut, absent du YAML de Four Seasons). Éteint, `recherche_client` et `envoyer_a_un_contact` ont la même signature, la même description et les mêmes requêtes qu'aujourd'hui, et un test le prouve.
11. **Les rappels** : option A, choisie par Julien le 18.12.2026. Le rappel sans heure reste à 9 h ; la maquette sera corrigée.
12. **« Relancé ? » pendant le chantier** ; le champ civilité viendra au lot 6.

## Rappels : option A retenue

A, recommandée. Le rappel part toujours sur WhatsApp, comme aujourd'hui : c'est la seule voie qui atteint Greg gestion fermée, et le fil du panneau est celui de WhatsApp (décision 1). En plus, le panneau le montre : `GENRES_DU_PANNEAU` gagne `rappel`, une route `GET /site/rappels` (compte signé) rend les rappels envoyés depuis sept jours, et la gestion en tire une ligne « Rappel » fermée par « Fait » (`alix_traites`). Pendant le chantier, les rappels du compte de Julien arrivent sur le WhatsApp de Julien.

B. Un rappel posé depuis le panneau n'arrive que dans le panneau. Il faut une colonne d'origine dans `megga_rappels` et un chemin d'envoi neuf ; gestion fermée, Greg ne le voit pas. Déconseillé.

## Contraintes du lot

- Greg ne voit rien : pour un compte hors liste, `index.html`, `/donnees`, `client.json`, la fiche client, Match, le menu et les routes du module répondent comme avant. Le test du lot 1 s'étend à `GET /alix/a-traiter` et `POST /alix/a-traiter/<id>`.
- Alix sur WhatsApp : `gestion.panneau` faux, mêmes outils, mêmes requêtes. Les routes neuves du socle ne sont appelées que par le module.
- Libellés au mot près (note « textes ») : « À traiter », « À relancer aujourd’hui », « Attend un appel », « Visiteur sans nom, 1 message », « N biens à rapprocher », « Fiche PDF en brouillon », « Rappel », « Voir les N », « Voir moins », « Appeler », « WhatsApp », « Contact », « Fiche PDF », « Relancé ? », « Oui », « Plus tard », « Conversation », « Visite fixée ? », « Ajouter aux contacts », « Nom », « Enregistrer », « Nom manquant », « Terminée », « Fait », « Fait : <nom> », « Alix, nouveau message » ; dans le fil : « J’ai noté la relance de … », « J’ai reporté la relance de … au JJ.MM. », « Quel jour et à quelle heure, la visite de … ? », « J’ai ajouté … aux contacts. », « J’ai noté la fiche … comme terminée. » ; sous une ligne reportée : « Attend un appel, rappel demain à 8 h ». Les traces de Contacts et de Notes (« Relancé le 18.12. », « Ajoutées par Alix ») ne sont pas de ce lot.
- Aucune donnée réelle dans les tests ; aucun geste en production sur un vrai client ; aucune ligne Versions ; un numéro de téléphone n'apparaît jamais dans une adresse (l'identifiant d'une ligne de visiteur est une empreinte).

---

### Tâche 1. Le réglage et les deux trous d'outils (megga-agents, megga-multi-agents)

**Fichiers :** `noyau/config.py` (`Gestion.panneau: bool = False`), `packs/immobilier/annonces.py` (`recherche_client`), `packs/immobilier/visiteurs.py` (`envoyer_a_un_contact` et `confirmer_envoi`), `packs/immobilier/gestion.py` (`CHEMIN` : `…/envois`) ; test `tests/test_outils_panneau.py` (nouveau).

**Interfaces :**
- Réglage allumé, `recherche_client` gagne `statut`, `dernier_contact` (AAAA-MM-JJ ou « aujourd'hui »), `relance` (AAAA-MM-JJ, « aucune » l'efface), envoyés en `suivi`.
- Réglage allumé, un envoi confirmé d'une annonce ou d'une fiche à un numéro qui est celui d'une recherche inscrit `POST /clients/recherches/<id>/envois {slug, date}` ; un échec d'inscription ne retire pas l'envoi et se dit.

- [ ] Étape 1 : tests qui échouent. `eteint_meme_outil` (réglage absent : signature, description et corps envoyés identiques à ceux d'aujourd'hui, octet pour octet) ; `eteint_aucune_inscription` (un envoi confirmé n'appelle pas `/envois`) ; `allume_suivi` (relance et dernier contact partent dans `suivi`) ; `allume_inscription` (l'envoi s'inscrit dans la bonne recherche ; numéro sans recherche : rien) ; `yaml_four_seasons_eteint`.
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `pytest tests/` en entier. Étape 5 : commit.

### Tâche 2. Les routes du socle pour le panneau (megga-agents, megga-backend)

**Fichiers :** `noyau/app.py`, `porte/src/index.js` ; tests `tests/test_site_conversation.py`, `porte/test/api.test.js`.

**Interfaces :**
- `POST /site/conversation/trace {texte}` → `200 {id, quand}` : un message d'Alix ajouté au fil de la personne du compte signé (empreinte du texte signée), sans tour, sans WhatsApp, 500 caractères au plus. Mêmes refus que `/site/conversation` (401, 403, 400).
- Rappels (option A) : `GENRES_DU_PANNEAU` gagne `rappel` ; `GET /site/rappels` → `{rappels: [{id, texte, quand, etat}]}` (en attente, et envoyés depuis sept jours).
- La porte sert `/site/:client/conversation/trace` (POST) et `/site/:client/rappels` (GET), sur le modèle de `conversation`.

- [ ] Étape 1 : tests qui échouent (trace ajoutée au fil et rendue par `GET /site/conversation`, aucun envoi, compte refusé 403, texte trop long 400 ; rappels de la personne seulement). Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : tests du noyau et de la porte en entier. Étape 5 : commit.

### Tâche 3. « À traiter » dans la gestion (fourseasonsproperties, megga-base-donnees puis megga-backend)

**Fichiers :** créer `templates/myproperties/gestion/alix-traiter.mjs` ; modifier `alix.mjs` (`relevantDAlix`), `clients.mjs` (exporter la règle de Match et la lecture des recherches visibles si besoin) ; tests `tests/gestion-alix-traiter.test.mjs` (nouveau, dans `npm test`), `tests/gestion-alix-panneau.test.mjs`.

**Table (D1, la base des annonces comme `alix_actions`, créée à la demande) :**
```sql
CREATE TABLE IF NOT EXISTS alix_traites (
  compte TEXT NOT NULL,      -- le courtier
  ligne TEXT NOT NULL,       -- l'identifiant de la ligne
  geste TEXT NOT NULL,       -- fait | plus-tard | oui | ajoute | terminee
  jusqua INTEGER,            -- ms : une ligne reportée revient à cette heure ; NULL : fermée
  quand INTEGER NOT NULL,
  PRIMARY KEY (compte, ligne)
);
```

**Interfaces :**
- `GET /alix/a-traiter` → `{lignes: [{id, genre, personne, bien, question, gestes, depuis}], total}`, du plus urgent au moins urgent : `relance` (`r-<id>`), `appel` (`d-<empreinte>`), `visiteur` (`v-<empreinte>`), `match` (`m`), `brouillon` (`f-<slug>`), `rappel` (`p-<id>`). Jamais d'adresse ; le numéro seulement dans le corps, pour « Appeler » et « WhatsApp ».
- `POST /alix/a-traiter/<id>` `{geste, nom?}` → `{lignes, total, trace}`. Relance : `oui` (dernier contact au jour, relance vidée), `plus-tard` (relance au lendemain). Appel : `oui`, `plus-tard` (demain 8 h). Visiteur : `ajoute` avec `nom` (400 « Nom manquant » sans nom). Brouillon : `terminee`. Rappel : `fait`. Chaque geste écrit, puis envoie sa phrase au fil (`/site/conversation/trace`) ; un échec de la trace n'annule pas le geste.
- Mêmes droits que les routes d'où viennent les données : un courtier ne voit que ses recherches, un admin toutes.

- [ ] Étape 1 : tests qui échouent. `relance_due_oui` (la ligne part, `dernierContact` au jour, `relance` vide, `total` baisse, trace envoyée) ; `relance_plus_tard` ; `relance_future_absente` ; `conclue_absente` ; `match_compte` (même règle que `nbATraiterMatch`) ; `brouillon_terminee` ; `demande_oui_et_plus_tard` (revient le lendemain à 8 h) ; `visiteur_sans_nom` (connu : absent ; « Ajouter aux contacts » crée la recherche) ; `numero_jamais_dans_l_adresse` ; `autre_compte` ; `greg_ne_voit_rien` (404 sur les deux routes hors liste, comme au lot 1) ; `socle_endormi` (le journal et les rappels en panne n'empêchent pas les autres lignes).
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `npm test` en entier. Étape 5 : commit.

### Tâche 4. Le bandeau (fourseasonsproperties, megga-frontend)

**Fichiers :** `templates/myproperties/gestion/app/alix.js`, `app/alix.css`, `app/api.js` ; test `tests/gestion-navigateur.test.mjs`.

Repris de `Main.dc.html` : le bandeau au-dessus du fil, trois lignes, « Voir les N » et « Voir moins » ; le titre « À traiter » le replie en « › À traiter N » dans l'en-tête, et replié il le reste ; chaque ligne (initiales, nom, ce qu'elle attend) s'ouvre sur place et montre ses gestes ; « Appeler » (`tel:`) et « WhatsApp » ouvrent l'application ; « Contact », « Fiche PDF », « Conversation » et la ligne Match ouvrent leur écran à côté du panneau ; la coche « Fait » ; le focus passe à la ligne suivante ou au champ après un geste ; « Nom manquant » sous un nom vide. Le bouton passe en sable et se lit « Alix, nouveau message » tant que le bandeau a une ligne et que le panneau est fermé. Le bandeau se relit à l'ouverture du panneau et après chaque réponse d'Alix.

- [ ] Étape 1 : test navigateur qui échoue (gestion simulée avec une relance due) : la ligne « À relancer aujourd’hui », « Relancé ? », « Oui » ; la ligne part, « À traiter » passe de 2 à 1, la fiche du client montre la date du jour, la phrase d'Alix arrive dans le fil ; compte hors liste : ni bandeau ni bouton. En 1440×900 et 390×844.
- [ ] Étape 2 : il échoue. Étape 3 : coder. Étape 4 : `npm run test:navigateur` en entier. Étape 5 : commit.

### Tâche 5. Vérification et PR

- [ ] `npm test`, `npm run test:navigateur` ; `pytest tests/` et les tests de la porte.
- [ ] Le test « le compte de Greg ne voit rien », étendu à `/alix/a-traiter` et `/alix/a-traiter/<id>`, à la fiche client et à Match.
- [ ] La gestion servie en local, porte simulée, les cinq boucles jouées dans le navigateur à 1440×900 et 390×844, puis avec un compte hors liste.
- [ ] `origin/main` fusionnée dans la branche quand #257 l'est (jamais de rebase). Deux PR en brouillon, poussées, non fusionnées, sans ligne Versions. Le worktree de megga-agents supprimé.

## Vérifications

- `npm test` a besoin de `beautifulsoup4` pour `tests/preparer-site.test.mjs` (voir le plan du lot 1).
- megga-agents : `/Users/megga/megga-agents-lot3/.venv` (uv, `pip install -e ".[test]"`) ; le `.venv` du checkout principal n'a ni `pypdf` ni `pillow`.
