# Alix en panneau, lot 4 : les documents. Plan de tâches

> Pour les agents qui exécutent : chaque tâche part à un agent `megga-*` (une à la fois, Mac 16 Go), la session vérifie, teste et commite. Cases à cocher (`- [ ]`) pour le suivi.

**But :** depuis le panneau, le compte de la liste dépose un PDF ou une photo, Alix le lit ; elle compose une fiche (bien du site ou hors du site) dont la carte et les étapes s'écrivent dans le fil ; « Enlève le prix » la retouche ; « Envoie la fiche à X » ne part qu'après « Envoyer », et l'envoi s'inscrit dans la recherche du client. Le compte de Greg et Alix sur WhatsApp ne voient rien de changé.

**Architecture :** côté socle, un aiguillage autour de l'expéditeur WhatsApp garde, pendant un tour du panneau, ce que les outils envoient à la personne du tour (fiche, aperçu, photos, textes) au lieu de l'envoyer ; le tour du panneau tourne en tâche de fond, la gestion relit son état (étapes, puis réponse et pièces). Côté gestion, les pièces vont dans R2 sous `alix/`, préfixe qu'aucune route publique ne sert, et une table D1 `alix_pieces` les rattache au compte et au message.

**Dépôts :** `fourseasonsproperties` (branche `claude/alix-panneau-lot-4-70f092`, partie de celle du lot 3 ; `origin/main` fusionnée quand #263 l'est, jamais de rebase) et `megga-agents` (worktree `/Users/megga/megga-agents-lot4`, branche `claude/alix-panneau-lot-4`, partie de `claude/alix-panneau-lot-3`, megga-agents#638).

**Spec :** `2026-12-18-alix-panneau-gestion.md` (« Mise en service », « Règles communes », « Lot 4 »), les plans des lots 1 à 3, la maquette « Alix dans la gestion » (planches `Alix-document`, `Alix-photo`, `Alix-envoi`, notes « essai » et « textes »).

## Ce qui existe, mesuré le 18.12.2026 (megga-agents b107b462, gestion d62ea37e)

Les envois que les outils font eux-mêmes passent tous par `s.exp` (l'`Expediteur` de `noyau/whatsapp.py`), jamais par la réponse du tour. Pendant un tour de `/site/conversation`, ils partent aujourd'hui sur le WhatsApp de la personne reliée au compte :

| Outil | Ce qui part, et vers qui |
|---|---|
| `fiche_pdf` (`annonces.py:3565`) | la fiche, document, à la personne |
| `modifier_fiche` (`annonces.py:3794`) | la fiche retouchée, à la personne ; pour un bien du site, la fiche est d'abord enregistrée dans la gestion (`PUT /annonces/<slug>/fiche`) |
| `envoyer_a_un_contact` (`visiteurs.py:859`, `861`) | l'aperçu (la fiche exacte, ou le message avec le mot de passe), à la personne ; rien au client avant `confirmer_envoi` |
| `confirmer_envoi` (`visiteurs.py`, `self.ecrire`) | la fiche ou le message, au client |
| `envoyer_mot_de_passe`, `redonner_mot_de_passe_acces`, `secret_ou_dire` (`annonces.py:2382`) | le titre puis le mot de passe, deux textes, à la personne |
| `envoyer_video` (`annonces.py:2840`) | un lien signé, texte ou document, à la personne |
| `montrer_biens` (`annonces.py:2884`) | un carrousel, à la personne |
| `formulaire_annonce` (`annonces.py:2970`) | un formulaire WhatsApp (Flow), à la personne |
| `message_client` (`annonces.py:2995`) | le message prêt à transférer, à la personne |
| `photos_du_pdf` (`annonces.py:3998`) | les photos tirées du PDF, une image chacune, à la personne |
| `montrer_annonces` (`marche.py:329`) | les annonces du marché, textes avec aperçu, à la personne |
| `repondre_visiteur`, `repondre_partenaire` et le réseau (`visiteurs.py`, `reseau.py:542`, `777`) | à un tiers, tout de suite, comme sur WhatsApp |

Hors d'un tour : les rappels, le mot du matin, la veille du marché, les recherches des partenaires (`envois.py`, `bonjour.py`, `recherches.py`, `marche.py:583`) partent en arrière-plan ; rien du panneau ne les touche.

Autres mesures :
- `fiche_pdf` et `modifier_fiche` attendent `s.exp.televerser` (envoi des octets chez Meta, rien ne part à personne) puis `s.exp.document`. `noter_envoi(personne, "document", nom)` met la fiche au fil ; `GET /site/conversation` ne la rend pas (genres `texte`, `vocal`, `rappel`, `trace`).
- Le tour par API est coupé à 110 s (`noyau/api.py:35`, `DELAI_TOUR`), la porte à 90 s (`porte/src/index.js:306`). Une fiche d'un bien hors du site lit les photos, rédige, contrôle les faits, compose : jusqu'à 3 minutes.
- Les médias d'une personne sont numérotés dans `s.medias` (`media_id`, genre, type, nom) ; les outils lisent leurs octets par `s.exp.telecharger(media_id)` ou `telecharger_vers` (`annonces.py:1289`, `1327`, `tour.py:533`). Le disque du conteneur se perd quand Alix s'endort.
- `envoyer_a_un_contact(fiche=True)` compose toujours la fiche anonyme du bien du site, avec son prix (`fiche_du_site(…, "anonyme", langue, False)`). Une fiche retouchée « sans prix » dans le fil n'est donc pas celle qui part au client. Il n'envoie pas une fiche d'un bien hors du site.
- L'écran Fiches PDF (`GET /fiches`, `actions.mjs:203`) a une ligne par bien non archivé, fiche ou pas. Seule une écriture `PUT /annonces/<slug>/fiche` y change quelque chose (titre, vignette, contenu de l'éditeur). Une fiche hors du site reste dans l'état du socle (`ranger_fiche_hors_site`) et n'y apparaît jamais.
- L'inscription d'un envoi dans la recherche du client (lot 3) ne se fait que si `gestion.panneau` est allumé, éteint pour Four Seasons jusqu'au jour J.

## Décisions de ce plan

Les décisions 1 à 3 répondent aux trois questions de la session chef d'orchestre ; elles attendent sa réponse avant d'être codées.

1. **Rien ne part à la personne pendant un tour du panneau.** `noyau/panneau.py` gagne `Aiguillage`, une enveloppe de l'expéditeur posée une fois à la création de l'app. Hors d'un tour ouvert, chaque appel passe tel quel (test octet pour octet). Pendant un tour ouvert, un envoi dont le destinataire est la personne du tour est gardé dans le tour au lieu de partir : document et image deviennent des pièces (leurs octets, repris de `televerser` dans le même tour), un texte devient un message d'Alix rendu au panneau, un carrousel son introduction, un document par lien (vidéo) une pièce `lien`. Le formulaire WhatsApp lève une erreur (« le formulaire n'existe que sur WhatsApp »). `televerser` envoie toujours les octets chez Meta (l'aperçu d'`envoyer_a_un_contact` garde son `media_id` pour `confirmer_envoi`) et en garde une copie dans le tour. Un envoi à un tiers passe tel quel. Le tour se ferme avant de rendre : une tâche lancée pendant le tour qui envoie après retrouve le comportement d'aujourd'hui. Aucun outil ne change.
2. **Mots de passe : montrés une fois, gardés nulle part.** Les deux textes d'`envoyer_secret` reviennent au panneau dans `messages` ; la gestion les affiche sans les ranger (ni D1, ni fil) ; un rechargement les perd, comme un message WhatsApp qu'on efface.
3. **Le tour du panneau en tâche de fond, relu par la gestion.** `POST /site/conversation` lance le tour et attend 20 s : fini, il rend la réponse comme aujourd'hui ; sinon `202 {en_cours: true}`. `GET /site/conversation/tour?tour=` rend `{en_cours, etapes}` puis, à la fin, `{reponse, id, quand, cartes, pieces, messages}`. Le panneau relit toutes les 1,5 s. Délai d'un tour du panneau : 240 s. `POST /site/conversation/arreter {tour}` annule la tâche. L'état d'un tour fini reste 10 minutes, 20 tours au plus. Coût : trois routes au noyau et à la porte, une relecture toutes les 1,5 s pendant une composition (120 requêtes pour 3 minutes, chacune une lecture de session et de la liste R2 dans la gestion) ; un conteneur qui redémarre en plein tour perd l'état, le panneau dit « Pas de réponse ». Écarté : un flux (NDJSON) de bout en bout, qui demande de porter la porte à 240 s, se coupe quand l'iPhone met Safari en veille, et perd alors la fiche.
4. **Les étapes sont des codes**, posés par `panneau.etape(code, n=0)` dans `fiche_pdf` et `modifier_fiche` : `photos` (avec le nombre de photos), `texte`, `page`. Le panneau les dit avec les phrases validées : bien du site « Je regarde les photos », « Je mets en page » ; hors du site « Je regarde la photo » (une photo) ou « Je regarde les photos », « J’écris le texte », « Je mets en page ». Hors d'un tour, `etape` ne fait rien.
5. **Fiches PDF pendant le chantier (question 3).** Une fiche faite depuis le panneau n'entre pas dans Fiches PDF : `fiche_pdf` n'écrit rien dans la gestion, et une fiche hors du site reste dans le socle. Elle vit dans le panneau (carte, aperçu, `alix_pieces`). La maquette veut qu'une fiche hors du site « s'ajoute à Fiches PDF avec l'étoile d'Alix » : c'est un genre de ligne neuf que Greg verrait, reporté au jour J. Reste `modifier_fiche` sur un bien du site, qui enregistre la fiche dans la gestion comme sur WhatsApp : Greg verrait la retouche. Proposé : les essais en production ne retouchent qu'une fiche hors du site ; « Enlève le prix » sur un bien du site passe par `fiche_pdf(sans_prix=True)`, qui n'écrit rien. Un verrou dans la gestion (refuser `PUT …/fiche` d'Alix pendant un tour du panneau) est possible ; il n'est pas proposé, parce qu'il change ce qu'Alix sait faire dans le panneau.
6. **« Envoyer » est un geste, pas un tour.** Le noyau gagne `GET /site/envoi` (l'envoi préparé de la personne : `{nom, sujet, document, quand}` ou `null`) et `POST /site/envoi {geste: "envoyer"|"annuler"}`. `envoyer` appelle le cœur de `confirmer_envoi`, sorti dans une fonction que l'outil appelle aussi (même signature, même description, mêmes contrôles : 15 minutes, plafond du jour, fenêtre de 24 heures, numéro bloqué), sans inscription. La gestion montre l'envoi préparé comme une ligne « À traiter » (« Envoyer à … ? », « Envoyer », « Annuler ») et, après un envoi réussi, l'inscrit elle-même dans la seule recherche dont le client a ce numéro (`POST /clients/recherches/<id>/envois`), puis écrit au fil « J’ai envoyé la fiche à … sur WhatsApp. » ou « Je n’ai rien envoyé. ». Ainsi l'inscription ne dépend pas de `gestion.panneau`, et Alix sur WhatsApp ne change pas. Un « oui » écrit dans le fil reste possible : Alix appelle alors `confirmer_envoi`, comme aujourd'hui.
7. **Les pièces déposées.** `POST /api/gestion/alix/pieces?nom=` (octets d'un fichier) : PDF jusqu'à 30 Mo (`POIDS_DOCUMENT`), photo JPEG, PNG ou WebP jusqu'à 15 Mo, type reconnu aux octets (`typeDocument`), le reste refusé. Rangée dans R2 sous `alix/depots/<courtier>/<cle>.<ext>` (`cle` : l'id de la pièce, `p` et 24 hexadécimaux), ligne dans `alix_pieces`. `POST /alix/conversation` accepte `pieces: [<id>]` (quatre au plus, du compte de la session) et les envoie au noyau en `pieces: [{cle, nom, type}]`. Le noyau les numérote comme des médias reçus (`media_id` `panneau:<compte>:<cle>`) et ajoute au texte les lignes de `decrire_media`. L'aiguillage lit leurs octets dans la gestion (`GET /alix/pieces/<cle>` avec la clé et le compte d'Alix), jamais sur un disque qui se perd. La gestion ne sert une pièce à Alix que pour un compte dont le panneau est ouvert, et à l'admin connecté que pour son propre compte.
8. **Les pièces d'Alix** (fiche, aperçu, photos tirées d'un PDF) sont copiées par la gestion à la fin du tour dans R2 sous `alix/pieces/<courtier>/<cle>.<ext>`, et rattachées au message d'Alix dans `alix_pieces`. `GET /alix/conversation` les rend sous leur message.
9. **L'aperçu** reprend la planche « document » : par-dessus la gestion, le fond inerte, « Télécharger », « Fermer » (la croix et Échap), « Modifier » pour une fiche d'un bien du site (ouvre Fiches PDF sur ce bien), « Voir la photo ». Les pages d'un PDF défilent dans le lecteur du navigateur (`<iframe>` sur la route de la pièce) ; sur iPhone, à mesurer en tâche 5 : si Safari n'y montre que la première page, l'aperçu ouvre le PDF dans un nouvel onglet.

## Contraintes du lot

- Greg ne voit rien : pour un compte hors liste, `index.html`, `/donnees`, `client.json`, Fiches PDF (`GET /fiches`, la fiche d'un bien) et toutes les routes du module, neuves comprises, répondent comme avant. Le test du lot 1 s'étend à `/alix/pieces`, `/alix/pieces/<cle>`, `/alix/conversation/tour`, `/alix/conversation/arreter` et `GET /fiches` après une fiche faite dans le panneau.
- Alix sur WhatsApp : hors d'un tour du panneau, l'expéditeur reçoit les mêmes appels qu'aujourd'hui, et `confirmer_envoi` rend les mêmes textes (tests). Les routes neuves du socle ne sont appelées que par le module.
- Aucun envoi à un vrai client pendant les essais : tests avec un expéditeur factice ; essai local vers un faux socle ou le numéro de Julien (+41766080408) ; un essai en production se demande d'abord à la session chef.
- Libellés au mot près (note « textes ») : « Ajouter », « Prendre une photo », « Joindre un document », « Photo », « Retirer », « pages », « PDF », « La voici. », « Modifier », « Télécharger », « Fermer », « PDF, 3 pages », « Voir la photo », « Arrêter », « Envoyer à … ? », « Envoyer », « Annuler », « Je n’ai rien envoyé. », « J’ai envoyé la fiche à … sur WhatsApp. », « Fiche PDF envoyée à … », « Il me faut au moins une photo du bien. », et les étapes de la décision 4. Un texte absent de la note (une erreur de dépôt : type refusé, fichier trop lourd) se soumet à la session chef avant d'être codé ; d'ici là, ceux de `pieces.mjs` (`MESSAGES.type`, `MESSAGES.poids`), déjà vus par Greg.
- Aucune donnée réelle dans les tests ; aucune ligne Versions ; un numéro n'apparaît jamais dans une adresse.

## Review Focus

- Un tour du panneau qui lance une tâche de fond (`asyncio.create_task` hérite du contexte) : l'envoi qui survient après la fermeture du tour part comme aujourd'hui, il n'est ni gardé dans un tour mort ni perdu. Test dans la tâche 1.
- Deux onglets : un second POST pendant une composition attend son tour (`_a_son_tour`) ; la relecture d'un tour par un autre compte rend 404. Test dans la tâche 2.
- Un PDF chiffré, vide ou de 30 Mo tout juste : `lire_pdf` le dit ; 30 Mo + 1 octet est refusé avant R2. Tests dans les tâches 3 et 1.
- « Arrêter » pendant `televerser` ou après l'écriture d'une fiche : la carte part, rien n'est envoyé ; ce qui est déjà enregistré le reste, et le fil n'a pas de réponse. Test dans la tâche 2.
- Un envoi préparé depuis WhatsApp apparaît aussi dans « À traiter » (même personne, même état) : « Envoyer » le fait partir une fois ; un second « Envoyer » rend « aucun envoi préparé ». Test dans la tâche 4.

---

### Tâche 1. L'aiguillage et les étapes (megga-agents, megga-multi-agents)

**Fichiers :** `noyau/panneau.py`, `noyau/app.py` (l'expéditeur enveloppé à la création), `packs/immobilier/annonces.py` (`panneau.etape` dans `fiche_pdf`, `modifier_fiche`, `fiche_du_site`), le lecteur des pièces du panneau (`packs/immobilier/gestion.py`, `Gestion.octets` sur `/alix/pieces/<cle>`) ; test `tests/test_panneau_aiguillage.py` (nouveau).

**Interfaces :**
- `dans_le_tour(tour, personne)` pose `{"tour", "personne", "refs": [], "pieces": [], "messages": [], "etapes": [], "televerses": {}, "ouvert": True}` et met `ouvert` à faux en sortant.
- `class Aiguillage` : `__init__(self, exp, lecteur=None)` ; mêmes méthodes que l'`Expediteur`, `__getattr__` pour le reste. `lecteur(compte, cle) -> bytes`, appelé par `telecharger` et `telecharger_vers` pour un `media_id` `panneau:<compte>:<cle>`.
- Pièce gardée : `{"n", "genre": "document"|"image"|"lien", "nom", "type", "legende", "octets" | "lien"}` ; 40 Mo au plus par tour, au-delà l'envoi lève une erreur.
- `etape(code: str, n: int = 0)` : `code` dans `{"photos", "texte", "page"}`.

- [ ] Étape 1 : tests qui échouent. `hors_tour_meme_appels` (chaque méthode : l'expéditeur dessous reçoit les mêmes arguments) ; `fiche_gardee` (`televerser` puis `document` vers la personne : une pièce aux mêmes octets, `document` dessous jamais appelé, `televerser` dessous appelé) ; `tiers_passe` (`document` vers un autre numéro pendant le tour : envoyé) ; `textes_gardes` (`texte` vers la personne : dans `messages`) ; `formulaire_refuse` ; `tache_apres_le_tour` (une tâche créée dans le tour envoie après sa fermeture : envoyé dessous) ; `piece_du_panneau` (`telecharger("panneau:julien-essai:<cle>")` appelle le lecteur) ; `etapes_fiche_hors_site` (`fiche_pdf` sans slug avec deux photos : `photos(2)`, `texte`, `page` dans l'ordre) ; `etapes_fiche_du_site` (`photos`, `page`).
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `pytest tests/` en entier. Étape 5 : commit « Panneau d'Alix, lot 4 : l'aiguillage des envois pendant un tour du panneau ».

### Tâche 2. Le tour en tâche de fond, les pièces et l'envoi (megga-agents, megga-backend)

**Fichiers :** `noyau/app.py`, `noyau/tour.py` (`repondre_api` : `delai`, `pieces`), `packs/immobilier/visiteurs.py` (le cœur de `confirmer_envoi` en fonction), `porte/src/index.js` ; tests `tests/test_site_conversation.py`, `tests/test_outils_panneau.py`, `porte/test/api.test.js`.

**Interfaces :**
- `POST /site/conversation {texte, tour, pieces?}` : `pieces` quatre au plus, `{cle: ^p[0-9a-f]{24}$ (l'id de la gestion), nom ≤ 120, type ∈ application/pdf|image/jpeg|image/png|image/webp}`. Fini en 20 s : `200 {reponse, id, quand, cartes, pieces, messages}` (`pieces` : `[{n, genre, nom, type, taille, legende, lien?}]`) ; sinon `202 {en_cours: true}`.
- `GET /site/conversation/tour?tour=` → `{en_cours: true, etapes: [{code, n}]}`, puis la réponse finie ; tour inconnu ou d'une autre personne : 404. `GET /site/conversation/piece?tour=&n=` → les octets, `content-type` de la pièce. `POST /site/conversation/arreter {tour}` → `{arrete: true}`.
- `GET /site/envoi` → `{envoi: {nom, numero, sujet, document, quand} | null}` ; `POST /site/envoi {geste}` → `{etat: "envoye"|"ouverture"|"echec"|"aucun", nom}`.
- Signature v2 inchangée, `chemin` de chaque route ; empreinte du corps JSON entier pour les POST neufs, du texte pour `/site/conversation`.
- La porte sert les cinq routes neuves, délai 90 s, comme `conversation`.

- [ ] Étape 1 : tests qui échouent. `rapide_200` ; `long_202_puis_fini` (un outil factice qui dure 25 s : 202, étapes relues, puis la réponse et la pièce) ; `autre_personne_404` ; `arreter` (la tâche annulée, aucune réponse au fil) ; `delai_240` ; `pieces_en_medias` (deux pièces : médias numérotés, lignes de `decrire_media` dans le texte du tour) ; `piece_hors_forme_400` ; `envoi_preparé_lu` ; `envoyer_une_fois` (second geste : `aucun`) ; `annuler_rien_ne_part` ; `confirmer_envoi_inchange` (l'outil rend les mêmes textes qu'avant pour chaque cas).
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `pytest tests/` et `npm test` de la porte en entier. Étape 5 : commit.

### Tâche 3. Les pièces dans la gestion (fourseasonsproperties, megga-base-donnees puis megga-backend)

**Fichiers :** créer `templates/myproperties/gestion/alix-pieces.mjs` ; modifier `alix.mjs`, `modules.mjs` (routes du module), `serveur.mjs` (Alix lit `/alix/pieces/<cle>`) ; tests `tests/gestion-alix-pieces.test.mjs` (nouveau, dans `npm test`), `tests/gestion-alix-panneau.test.mjs`, `tests/modules.test.mjs`.

**Table (D1, la base des recherches `RECHERCHES`, comme `alix_actions` : la base des annonces part dans Git ; créée à la demande) :**
```sql
CREATE TABLE IF NOT EXISTS alix_pieces (
  id TEXT PRIMARY KEY,        -- p + 24 hex, aussi la clé R2
  compte TEXT NOT NULL,       -- le courtier
  origine TEXT NOT NULL,      -- depot | alix
  message TEXT,               -- l'id du message d'Alix (origine alix), ou du message qui l'a portée (depot)
  genre TEXT NOT NULL,        -- document | image | lien
  nom TEXT NOT NULL, type TEXT NOT NULL, taille INTEGER NOT NULL,
  legende TEXT, lien TEXT,    -- lien : une vidéo, jamais rangée dans R2
  quand INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS alix_pieces_message ON alix_pieces (compte, message);
```

**Interfaces :** `POST /alix/pieces?nom=` → `201 {piece: {id, nom, type, taille, genre}}` ; `GET /alix/pieces/<id>` → les octets (`content-disposition` inline, `?telecharger=1` en pièce jointe, `no-store`, `x-content-type-options: nosniff`) ; Alix (`via: "alix"`) seulement pour un compte au panneau ouvert, `origine = depot` ; une pièce d'un autre compte : 404. R2 `alix/depots/<courtier>/<id>.<ext>` et `alix/pieces/<courtier>/<id>.<ext>`.

- [ ] Étape 1 : tests qui échouent. `depot_pdf` ; `depot_trop_lourd` (30 Mo + 1 : 413, rien dans R2) ; `type_refuse` (HTML nommé `.pdf` : 415) ; `autre_compte_404` ; `alix_lit_le_depot` (et 404 hors liste) ; `greg_ne_voit_rien` (les routes neuves 404 hors liste, `GET /fiches` identique) ; `prefixe_jamais_public` (le worker des sites ne sert pas `alix/…`).
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `npm test` en entier. Étape 5 : commit.

### Tâche 4. La conversation relue, les pièces d'Alix et l'envoi (fourseasonsproperties, megga-backend)

**Fichiers :** `alix.mjs`, `alix-pieces.mjs`, `alix-traiter.mjs` (la ligne `envoi`) ; tests `tests/gestion-alix-conversation.test.mjs`, `tests/gestion-alix-traiter.test.mjs`.

**Interfaces :**
- `POST /alix/conversation {texte, pieces?}` → la réponse finie, ou `202 {en_cours: true, tour}`. `GET /alix/conversation/tour?tour=` → `{en_cours, etapes}` ou la réponse finie `{reponse, id, quand, cartes, actions, pieces, messages}`, une fois : les pièces sont copiées dans R2 et rangées avant de rendre. `POST /alix/conversation/arreter {tour}`. Le tour est celui ouvert par ce compte (`alix_tours`), sinon 404.
- `GET /alix/conversation` : chaque message d'Alix porte ses `pieces`.
- « À traiter » : ligne `envoi` (`e-<quand>`), question « Envoyer à … ? », gestes `envoyer`, `annuler`. `envoyer` : `POST /site/envoi`, puis, si `etat = envoye` et que le document vient d'un bien du site, l'inscription dans la seule recherche au même numéro, puis la trace. La trace et l'inscription en panne n'annulent pas l'envoi.

- [ ] Étape 1 : tests qui échouent (porte simulée). `rapide` ; `long_puis_relu` ; `pieces_rangees` ; `tour_d_un_autre_404` ; `arreter` ; `envoi_ligne` ; `envoyer_inscrit` (la recherche au numéro reçoit l'envoi, la trace part) ; `envoyer_sans_recherche` ; `annuler` (« Je n’ai rien envoyé. ») ; `greg_ne_voit_rien` étendu.
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `npm test` en entier. Étape 5 : commit.

### Tâche 5. Le panneau : le plus, la carte qui se compose, l'aperçu (fourseasonsproperties, megga-frontend)

**Fichiers :** `app/alix.js`, `app/alix.css`, `app/api.js` ; test `tests/gestion-navigateur.test.mjs`.

Repris des planches `Alix-document`, `Alix-photo`, `Alix-envoi` : le plus à gauche du champ et son menu ; la puce de la pièce au-dessus du champ, la croix « Retirer » ; la pièce envoyée sous la bulle de Greg (vignette de la première page ou de la photo, « PDF, N pages », « Photo ») ; pendant une composition, la carte de la fiche déjà dans le fil, la petite page qui se remplit et l'étape dessous, puis « La voici. », le titre, « PDF » et l'heure ; « Arrêter » à la place d'« Envoyer » pendant l'attente, qui retire la carte ; l'aperçu (décision 9) ; la ligne « Envoyer à … ? » du bandeau. Les skills de design de `~/.claude/CLAUDE.md` s'appliquent ; les règles de Julien passent avant.

- [ ] Étape 1 : test navigateur qui échoue (porte simulée) : joindre un PDF, l'envoyer, la réponse dit son contenu ; « Fais une fiche… » avec une photo : la carte et ses trois étapes, puis « La voici. » ; l'aperçu s'ouvre, Échap le ferme ; « Envoyer » de la ligne « Envoyer à … ? » : la trace arrive ; compte hors liste : ni plus ni aperçu. En 1440×900 et 390×844.
- [ ] Étape 2 : il échoue. Étape 3 : coder. Étape 4 : `npm run test:navigateur` en entier. Étape 5 : commit.

### Tâche 6. Vérification et PR

- [ ] `npm test`, `npm run test:navigateur` ; `pytest tests/` et les tests de la porte.
- [ ] La gestion servie en local, porte simulée : PDF déposé lu, fiche d'un bien du site et hors du site, « Enlève le prix », « Envoie la fiche à X » puis « Envoyer » vers un faux socle ; à 1440×900 et 390×844 ; puis un compte hors liste.
- [ ] `origin/main` fusionnée quand #263 l'est. Deux PR en brouillon, poussées, non fusionnées, sans ligne Versions. Le worktree `/Users/megga/megga-agents-lot4` supprimé. Relecture megga-securite-appli recommandée (dépôt de fichiers, envoi à un tiers), pas lancée.

## Vérifications

- `npm test` a besoin de `beautifulsoup4` pour `tests/preparer-site.test.mjs` (voir le plan du lot 1).
- megga-agents : un `.venv` dans `/Users/megga/megga-agents-lot4` (uv, `pip install -e ".[test]"`).
