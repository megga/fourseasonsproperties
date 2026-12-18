# Alix en panneau dans la gestion : plan d'intégration en lots

> Pour les agents qui exécutent : chaque lot reçoit son plan de tâches détaillé (superpowers:writing-plans) au moment où il démarre, puis s'exécute avec superpowers:subagent-driven-development. Ce document fixe l'ordre, les frontières, les interfaces entre lots et ce que « fini » veut dire.

**But :** Greg parle à Alix depuis un panneau de la gestion, sur ordinateur et sur iPhone, et Alix agit dans la gestion sous ses yeux.

**Architecture :** le panneau est du JavaScript sans framework, comme le reste de `templates/myproperties/gestion/app/`. Il parle à une route de la gestion (`/api/gestion/alix/…`), qui parle au socle MEGGA par la porte, avec la clé du site, comme le journal le fait déjà. Alix garde ses outils actuels ; ses actions passent par les routes de la gestion avec `session.via === "alix"`.

**Dépôts :** `fourseasonsproperties` (gestion, écran et routes) et `megga-agents` (porte, noyau, consignes d'Alix).

**Référence :** la maquette « Alix dans la gestion » (https://claude.ai/artifact/F8NQ886DLYjPLgzUhskE1n), ses 15 planches et ses notes « essai » et « textes ». La note « textes » fixe les libellés, tous validés par Julien le 18.12.2026.

**Règle de mise en service (Julien, 18.12.2026) :** Greg est un client. Il ne voit rien du panneau avant que les six lots soient finis et vérifiés. Le code peut être fusionné et déployé lot par lot, mais il reste éteint pour lui jusqu'au dernier jour. La section « Mise en service » dit comment.

## Ce qui existe, mesuré le 18.12.2026

- La gestion n'a aucune conversation avec Alix. `gestion/alix.mjs` ne sert qu'une route, `GET /api/gestion/alix/journal`, en lecture, réservée à l'admin.
- `gestion/socle.mjs` sait appeler la porte : `socle(env)` rend `{base, cle, client}`, `versSocle(env, route, corps)` poste sur `/site/<client>/<route>`.
- La porte (`megga-agents/porte/src/index.js`) sert `/site/:client/(bien|demande|acces|notes|journal|fiche-pdf|dictee)`. Aucune de ces routes ne fait parler Alix.
- Le noyau a `POST /api/messages` (`noyau/app.py:701`), qui rend `{reponse}` d'un seul bloc, en texte seul, pour un logiciel et un visiteur. Il ne sert pas le rôle gestionnaire.
- Les outils d'Alix existent déjà pour presque tous les gestes de la maquette : `modifier_annonce` (prix), `masquer_annonce`, `archiver_annonce`, `fiche_pdf`, `envoyer_a_un_contact`, `confirmer_envoi`, `ajouter_note`, `ajouter_document`, `lire_pdf`, `recherche_client`. L'inventaire complet est dans la note partagée `inventaire-outils-alix.md`.
- Trois trous connus dans ces outils : `recherche_client` n'écrit ni statut, ni dernier contact, ni relance ; `envoyer_a_un_contact` n'inscrit pas l'envoi dans la recherche du client ; Alix n'a pas accès à Match (`/clients/correspondances`).
- La dictée existe (`gestion/dictee.mjs`, `app/dictee.js`). Le suivi d'une recherche (statut, dernier contact, relance) est dans `gestion/clients.mjs:258`.

Non mesuré : la forme exacte de ce que le noyau garde d'un tour (outils appelés, résultats), dont dépendent les cartes du lot 2.

## Règles communes à tous les lots

- Aucun texte explicatif dans l'écran. Les libellés sont ceux de la note « textes », au mot près.
- Alix dit « je », nomme les personnes par leur nom, jamais par un identifiant.
- L'adresse d'un bien ne sort que pour Greg et Julien.
- Un seul cadre bleu autour d'un élément qui a le focus. 16 px au moins entre deux éléments.
- Le panneau est réservé à l'admin connecté. `session.via === "alix"` et un courtier reçoivent 403, comme pour le journal.
- La clé du site ne suit jamais une redirection. Les réponses de conversation sont en `no-store`.
- Aucun lot n'ajoute de ligne à la page Versions : Greg la lit. Une seule ligne V2.x.y, étiquetée Nouveauté, part le jour de la mise en service. Chaque déploiement se suit quand même sur les trois sites jusqu'au succès, et on vérifie après chacun que le compte de Greg ne voit rien de neuf.
- Rien de ce plan ne change ce qu'Alix fait sur WhatsApp avant la mise en service, sauf accord de Julien au cas par cas (voir « Mise en service »).
- Un agent lourd à la fois, un seul navigateur ou banc à la fois (Mac 16 Go).
- Relecture proposée une fois par lot, jamais lancée d'office. Elle est recommandée pour les lots 1 à 4.

## Décisions prises (Julien, 18.12.2026)

1. Le fil du panneau et le fil WhatsApp de Greg sont la même conversation, avec une seule mémoire. Une réponse donnée dans le panneau ne part pas sur WhatsApp.
2. Chacun a son propre fil dans le panneau, selon le compte connecté : Greg le sien, Julien le sien.
3. Le panneau vit derrière le module `alix-panneau` et derrière une liste de comptes. Voir « Mise en service ».

## Mise en service : rien pour Greg avant la fin

Deux verrous, posés dès la première tâche du lot 1, avant tout écran.

1. Le module `alix-panneau` dans `gestion/modules.mjs` porte toutes les routes `/alix/conversation`, `/alix/actions`, `/alix/a-traiter` et les scripts `app/alix.js`. Éteint dans `client.json`, ses routes rendent 404 et ses scripts ne sont pas écrits dans `index.html` (`scripts/site-config.mjs`). Il reste éteint sur Marbella et Dubaï.
2. Une liste de comptes, `GESTION_ALIX_PANNEAU_COMPTES`, lue côté serveur. Module allumé, seuls les comptes de la liste reçoivent `allume("alix-panneau")` dans `/donnees` et passent les routes ; les autres reçoivent 404 et ne voient ni bouton, ni panneau, ni bandeau. Pendant tout le chantier, la liste ne contient que le compte de Julien.

Ce que cela donne : chaque lot se fusionne et se déploie quand il est fini, Julien l'essaie en production avec son compte sur les vraies données, et le compte de Greg garde la gestion d'aujourd'hui, au pixel près. Un test le prouve à chaque lot : avec le compte de Greg, `index.html`, `/donnees` et les routes du module répondent comme avant le chantier.

Ce qui ne passe pas par ces verrous, et se règle à part :

- Les changements du socle qui touchent Alix sur WhatsApp : les deux trous d'outils du lot 3 (`recherche_client`, `envoyer_a_un_contact`) et les consignes du lot 5. Ils restent derrière un réglage du client, allumé le jour de la mise en service. Si Julien veut l'un d'eux plus tôt sur WhatsApp, il le dit, et ce changement sort alors seul, avec sa propre vérification.
- Les routes neuves de la porte et du noyau (`/site/conversation`) peuvent être en ligne : sans le module, rien ne les appelle.
- La table `alix_actions` du lot 2 ne s'écrit que si le module est allumé pour le compte qui parle.

Le jour de la mise en service, dans cet ordre :

1. Les six lots sont finis ; megga-finition-ui et megga-accessibilite ont rendu PASS ; megga-preuves a relu les preuves ; megga-securite-appli a relu les lots 1 et 4.
2. Julien a utilisé le panneau avec son compte et donne son accord.
3. Le réglage du socle s'allume (outils et consignes), puis le compte de Greg entre dans la liste.
4. La ligne V2.x.y part sur la page Versions.
5. Le déploiement se suit sur les trois sites jusqu'au succès, puis le panneau se vérifie avec le compte de Greg, sur ordinateur et sur iPhone.

Le retour en arrière : retirer le compte de Greg de la liste. À confirmer au lot 1 : si la liste est une variable du projet Pages, le retrait demande un redéploiement ; rangée dans D1 ou R2, il est immédiat. Recommandé : D1 ou R2.

---

## Lot 1. Le panneau et la conversation

**Ce que le panneau gagne (visible du seul compte de Julien jusqu'à la mise en service, comme pour tous les lots) :** le bouton Alix, le panneau sur ordinateur et la vue iPhone, le fil avec son historique, le champ, la dictée, les trois points puis les mots en fondu, le message « Pas de réponse » si Alix ne répond pas. Alix répond en texte, avec tous ses outils actuels.

**Première tâche du lot, avant tout écran :** le module `alix-panneau`, la liste de comptes et le test « le compte de Greg ne voit rien ».

**megga-agents (agent megga-backend, puis megga-multi-agents pour le tour) :**
- `noyau/app.py` : `POST /site/conversation` `{compte, texte}` rend `{reponse, id, quand}` ; `GET /site/conversation?compte=&avant=` rend `{messages:[{id, de:"greg"|"alix", texte, quand}], suite}`. La clé du site est vérifiée par `site(requete)`, déjà en place.
- Le compte de la gestion (`gregory-lyonnet`) se relie à la personne gestionnaire du socle par un réglage du client, jamais par un numéro passé dans la requête.
- `porte/src/index.js` : `/site/:client/conversation` en GET et POST, sur le modèle de `journal`. Délai : la porte attend 90 s, parce qu'Alix endormie met 20 à 60 s à se réveiller.
- Tests : `tests/test_site_conversation.py` (clé refusée 401, compte inconnu 403, tour rendu, historique paginé, débit) et `porte/test/api.test.js`.

**fourseasonsproperties (agent megga-frontend pour l'écran, megga-backend pour la route) :**
- `gestion/alix.mjs` : `relevantDAlix` accepte `/alix/conversation` ; `POST` `{texte}` et `GET ?avant=`. Le compte vient de la session, jamais du corps. Texte borné à 4 000 caractères.
- `gestion/app/alix.js` et `gestion/app/alix.css` (nouveaux) : le panneau, repris de la maquette. L'écriture mot à mot se joue dans le navigateur, sur la réponse reçue entière : environ 7 mots par seconde, un temps après une virgule ou un point, fondu sur les trois derniers mots, rien si le système demande moins d'animation.
- `gestion/index.html` : le bouton, le panneau, les deux fichiers.
- Accessibilité de la maquette à reprendre telle quelle : focus rendu au champ après une réponse, Échap ferme le panneau, le fond est inerte sur iPhone, « Alix écrit » et « Nouveau message d'Alix » annoncés.
- Tests : `tests/gestion-alix-conversation.test.mjs` (admin seul, 403 pour Alix et un courtier, 503 sans réglage, 502 avec `reessayer` si le socle dort, clé jamais redirigée) et un test navigateur dans `tests/gestion-navigateur.test.mjs` (ouvrir, écrire, recevoir, fermer au clavier).

**Fini quand :** en production, avec son compte, Julien écrit « Combien de biens à Cologny ? » dans le panneau et lit la réponse d'Alix, sur ordinateur et sur iPhone ; le compte de Greg ne voit aucun changement ; megga-accessibilite et megga-finition-ui rendent PASS contre la maquette.

**Dépend de :** rien. Les trois décisions sont prises.

## Lot 2. Les actions sur un bien, « Annuler » et la trace

**Ce que le panneau gagne :** les cartes bleues (bien, client), le prix barré sous la dernière baisse, « Annuler » sous la dernière action d'un bien, « Annulé » ensuite, et la trace de chaque geste dans le Suivi.

**megga-agents (megga-multi-agents) :**
- La réponse de `/site/conversation` gagne `cartes` et `actions` : `cartes:[{genre:"bien"|"client", ref, …}]`, `actions:[{id, genre:"prix"|"masquer"|"archiver"|"remettre", bien, annulable}]`. Le noyau les tire des outils appelés pendant le tour. À mesurer d'abord : ce que le tour garde aujourd'hui de ses appels d'outils.

**fourseasonsproperties (megga-backend, megga-base-donnees pour la table) :**
- Une table D1 `alix_actions` : `id, bien, genre, avant, apres, compte, quand, annulee`. Les routes de `gestion/actions.mjs` l'écrivent quand `session.via === "alix"`.
- `POST /api/gestion/alix/actions/<id>/annuler` : remet `avant`, refuse (409) si une action plus récente existe sur le même bien, écrit la trace dans le Suivi.
- `gestion/app/alix.js` : les cartes, « Annuler », le prix barré selon la règle de la maquette (dernière action du bien, non annulée).
- Tests : baisse puis annulation, annulation refusée après une seconde action, annulation deux fois, action faite par Greg à la main entre-temps (l'annulation est refusée et le dit).

**Fini quand :** « Baisse le prix de X à Y » change le prix sur le site, « Annuler » le remet, et le Suivi montre les deux lignes.

**Dépend de :** lot 1.

## Lot 3. « À traiter » et ses boucles

**Ce que le panneau gagne :** le bandeau repliable et ses cinq boucles : relances dues, appels attendus, visiteur sans nom, Match, fiches en brouillon. Chaque ligne se ferme par une action qui laisse une trace.

**fourseasonsproperties (megga-backend, megga-frontend) :**
- `GET /api/gestion/alix/a-traiter` rend `{lignes:[{id, genre, personne, bien, question, gestes}]}`, composé côté gestion à partir de `clients.mjs` (relance), `compteurs.mjs` (Match), `demandes.mjs`, `brouillons` et du journal d'Alix (visiteur sans nom).
- `POST /api/gestion/alix/a-traiter/<id>` `{geste}` : « Oui », « Plus tard », « Envoyer », « Annuler », le nom du visiteur. Chaque geste écrit dans la recherche du client ou dans les contacts.
- Les accords de la maquette : « Relancée ? » ou « Relancé ? » selon le client, « Plus tard » reporte au lendemain.

**Les rappels :** `rappeler`, `mes_rappels` et `annuler_rappel` existent dans `noyau/rappels.py`, mais refusent une personne servie par API (`api:`). Le compte de la gestion doit donc passer par la personne gestionnaire (décision 1 du lot 1). Un rappel arrivé donne un message d'Alix dans le fil et une ligne « Rappel » dans le bandeau, fermée par « Fait ».

**megga-agents (megga-multi-agents), derrière le réglage du client jusqu'à la mise en service :** combler les deux trous d'outils, `recherche_client` (statut, dernier contact, relance) et `envoyer_a_un_contact` (inscrire l'envoi), pour qu'une relance dite dans le fil ferme la même ligne que le bandeau.

**Fini quand :** une relance due le matin disparaît du bandeau après « Oui », la fiche du client porte la date du jour, et le compteur du bouton Alix suit.

**Dépend de :** lot 1. Indépendant du lot 2.

## Lot 4. Les documents

**Ce que le panneau gagne :** le menu +, la pièce jointe, la photo prise sur le moment, l'aperçu d'un PDF ou d'une image, et l'envoi d'une fiche avec confirmation.

- megga-agents : `/site/conversation` accepte `pieces:[{nom, type, cle}]` ; Alix lit le document avec `lire_pdf` et `photos_du_pdf`, déjà en place.
- fourseasonsproperties : le dépôt passe par `gestion/pieces.mjs` et R2 ; types et tailles bornés comme `#fichier-pdf` ; l'aperçu reprend la planche « document ».
- L'envoi d'une fiche garde ses deux temps (`fiche_pdf`, puis `confirmer_envoi`) : rien ne part sur WhatsApp sans le « Envoyer » de Greg.
- La fiche d'un bien hors du site (`fiche_pdf` sans slug : photos reçues, plaquette PDF, mots du courtier) se demande aussi dans le panneau. Elle est anonyme par défaut, comme dans le code. Sans photo, Alix répond « Il me faut au moins une photo du bien. »
- Pendant la composition, la carte est déjà dans le fil : la page se remplit, l'étape s'écrit dessous (« Je regarde la photo », « J’écris le texte », « Je mets en page » ; pour un bien du site, « Je regarde les photos », « Je mets en page »). Le noyau doit donc dire ses étapes pendant le tour : la réponse d'un seul bloc du lot 1 ne suffit pas ici, et la composition peut durer jusqu'à 3 minutes. Arrêter retire la carte.
- Une fiche se retouche à la suite (`modifier_fiche`) : sans prix, en anglais, avec les coordonnées, un autre titre. La carte recomposée remplace l'ancienne dans Fiches PDF.
- megga-securite-appli relit ce lot : dépôt de fichiers, envoi à un tiers.

**Fini quand :** Greg dépose un PDF, Alix en dit le contenu, et « Envoie la fiche à X » part après confirmation, avec la ligne dans la recherche du client.

**Dépend de :** lots 1 et 2 (cartes). L'inscription de l'envoi vient du lot 3.

## Lot 5. Ce qu'Alix dit

**Ce que le panneau gagne :** « Lequel ? » avec le titre quand deux biens se ressemblent, les refus nets (appel, e-mail, portails, agenda, paiements, suppression), les réponses sur le portefeuille en cartes, les messages qu'Alix envoie d'elle-même.

- megga-agents, agent megga-prompts : les consignes du rôle gestionnaire, derrière le réglage du client jusqu'à la mise en service, et un jeu d'évaluations tiré des phrases de la maquette (`refus()`, « Lequel », visite avec rappel, question sur le portefeuille).
- Les messages d'elle-même arrivent par `GET /site/conversation`, relu toutes les 30 s tant que le panneau est visible, sans prolonger la session.

**Fini quand :** le jeu d'évaluations passe, et chaque phrase de la note « textes » sort au mot près.

**Dépend de :** lot 1. Peut avancer en même temps que les lots 2 à 4.

## Lot 6. La recherche dans le fil et « Pas envoyé »

- `gestion/app/alix.js` seul : la loupe filtre les messages chargés, surligne le mot, annonce « 3 messages » ; sans réseau, le message reste avec « Pas envoyé » et se renvoie au retour du réseau.
- Décisions de la maquette du 18.12 à reprendre : pas de bouton « Copier » sous les réponses ; « Annuler » reste tel quel ; le point qui pulsait en fin de phrase est remplacé par le fondu des trois derniers mots.
- Point à trancher en le codant : les premières lettres perdues juste après un clic sur la loupe, relevées par la revue finition-ui dans la maquette.

**Fini quand :** les deux planches « seule » et « réseau » de la maquette se rejouent dans la gestion.

**Dépend de :** lot 1.

---

## Ordre et parallèles

Lot 1 d'abord, seul. Ensuite deux voies peuvent avancer l'une après l'autre sur ce Mac, ou en même temps dans des worktrees séparés si la machine le permet : la voie « données » (2, puis 3, puis 4) et la voie « paroles » (5, puis 6). Les lots 2, 3 et 4 touchent tous `gestion/app/alix.js` : jamais deux d'entre eux en même temps.

## Les risques qui comptent

0. Greg voit le chantier avant la fin. Les deux verrous et le test du compte de Greg, rejoué à chaque déploiement, sont là pour ça.
1. Alix endormie : 20 à 60 s avant la première réponse. Le panneau doit tenir cette attente sans paraître en panne (lot 1).
2. Greg modifie un bien à la main pendant qu'Alix agit. L'annulation ne doit jamais écraser sa modification (lot 2).
3. Un envoi WhatsApp ne se rattrape pas. La confirmation de Greg reste obligatoire, quel que soit le chemin (lot 4).
4. Deux onglets ouverts, ou le panneau et WhatsApp en même temps : un message ne doit ni se perdre ni apparaître deux fois (lot 1, décision 1).
5. Le compte connecté décide de qui parle. Rien dans le corps d'une requête ne doit permettre de parler au nom d'un autre (lot 1).
