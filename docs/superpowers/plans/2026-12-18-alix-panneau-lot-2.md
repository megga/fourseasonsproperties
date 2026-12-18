# Alix en panneau, lot 2 : les actions sur un bien, « Annuler » et la trace. Plan de tâches

> Pour les agents qui exécutent : chaque tâche part à un agent `megga-*` (une à la fois, Mac 16 Go), la session vérifie, teste et commite. Cases à cocher (`- [ ]`) pour le suivi.

**But :** depuis le panneau, le compte de la liste demande « Baisse le prix de X à Y », Alix le fait ; la carte du bien montre le nouveau prix et l'ancien barré, « Annuler » remet le prix ; le bloc « Suivi » de la fiche du bien montre les deux lignes. Le compte de Greg et Alix sur WhatsApp ne voient rien de changé.

**Dépôts :** `fourseasonsproperties` (branche `claude/alix-panneau-lot-2-63945b`) et `megga-agents` (branche `claude/alix-panneau-lot-2`, worktree neuf depuis `origin/main`).

**Spec :** `2026-12-18-alix-panneau-gestion.md` (« Mise en service », « Règles communes », « Lot 2 »), le plan du lot 1, la maquette (planches `Alix-prix`, `Alix-cache`, `Alix-archive` ; notes « essai » et « textes »).

## Ce que le tour garde aujourd'hui de ses appels d'outils (mesuré le 18.12.2026, megga-agents 84fc60d5)

- `Conversations._executer` (`noyau/tour.py:529`) appelle `agent.arun(...)` et ne garde de la sortie que `content` et `status`. La sortie d'Agno 3.2.0 (`RunOutput`) porte bien `tools: list[ToolExecution]` (`tool_name`, `tool_args`, `result` en texte, `tool_call_error`), mais elle est jetée. Les appels de `_conclure` (fin vide, seconde passe, reprise d'une phrase coupée) sont d'autres sorties, jetées aussi.
- `repondre_api` rend `(texte, echec)` ; le fil (`_noter_fil`) ne garde que le texte reçu et le texte envoyé. Rien d'un outil n'arrive à `/site/conversation`.
- Les outils d'annonces passent tous par `Gestion.appel` (`packs/immobilier/gestion.py:51`), avec la clé et `x-gestion-compte`. La gestion les voit en `session.via === "alix"`, sans rien qui dise si le tour vient de WhatsApp ou du panneau.
- Agno lance un outil asynchrone dans la tâche du tour et un outil synchrone par `asyncio.to_thread` : une `contextvars.ContextVar` posée avant le tour se lit dans `Gestion.appel`.
- Les gestes du lot 2 sont en deux temps : `modifier_annonce`, `masquer_annonce`, `archiver_annonce` préparent, `confirmer_action` écrit au message suivant, après un oui (`packs/immobilier/annonces.py:1550`, `1924`, `1955`, `1989`). L'écriture est `PUT /annonces/<slug>` `{sha, champs:{prix}}` ou `PUT /annonces/<slug>/visibilite` `{masquee | archivee}`.
- La porte relaie le corps du POST tel quel (`porte/src/index.js:312`) : elle n'a rien à changer.

## Décisions de ce plan (écarts au plan d'ensemble soumis à la session chef d'orchestre)

1. **La gestion compose `actions`, le noyau ne rend que `cartes`.** Le plan voulait que le noyau tire les deux des outils. Mais l'`id` d'une action est celui de la ligne d'`alix_actions`, que seule la gestion connaît, et `annulable` se juge au moment de l'affichage. La gestion tire un identifiant de tour (32 hex) pour chaque POST du panneau, l'envoie au noyau dans le corps (`{texte, tour}`), le noyau le pose dans une `ContextVar` pendant le tour, `Gestion.appel` l'envoie en en-tête `x-alix-tour`, et la gestion marque de ce tour les actions qu'elle écrit. La réponse du POST relit `alix_actions` par ce tour.
2. **Les cartes viennent de `Gestion.appel`, pas de `RunOutput.tools`.** Pendant un tour du panneau, chaque chemin `/annonces/<slug>[/…]` appelé donne une carte `bien`, chaque `/clients/recherches/<id>[/…]` une carte `client` ; dans l'ordre, sans doublon, quatre au plus. C'est un seul point de passage, qui ne dépend ni de la forme d'Agno ni des appels de `_conclure`. La gestion complète chaque carte (titre, commune, prix, vignette ; nom et budget du client), jamais l'adresse.
3. **L'identifiant de tour n'est pas signé.** Il ne fait que marquer des lignes : la gestion n'écrit que pour un compte dont le panneau est ouvert, et ne rend une action qu'à ce compte. Forme vérifiée des deux côtés (`^[0-9a-f]{32}$`).
4. **Le « Suivi » est un bloc neuf de la fiche du bien, posé par `app/alix.js`.** Il n'existe pas dans la gestion. `app/alix.js` n'est servi qu'aux comptes de la liste ; il ajoute le bloc à la fiche et le remplit par `GET /api/gestion/alix/actions?bien=<slug>`, route du module (404 hors liste). Pour Greg, la fiche reste octet pour octet celle d'aujourd'hui. Le bloc ne montre que les actions et annulations du panneau.
5. **Une baisse de prix prend deux messages.** Alix prépare, demande un oui, puis écrit (`confirmer_action`). La maquette la fait en un message. Changer ce temps toucherait Alix sur WhatsApp : c'est le lot 5, derrière le réglage du client.
6. **Un changement à la main se juge sur le champ de l'action.** L'annulation relit l'annonce : si le prix (ou `masquee`, `archivee`) n'est plus `apres`, 409. Une retouche de la description entre-temps n'empêche pas d'annuler une baisse de prix.

## Contraintes du lot

- Greg ne voit rien : pour un compte hors liste, `index.html`, `/donnees`, `client.json`, la fiche d'un bien et les routes du module répondent comme avant ; aucune ligne Suivi.
- Alix sur WhatsApp : sans `x-alix-tour`, la gestion n'écrit rien de neuf et rend la même réponse qu'avant. Un test le prouve. Le noyau n'envoie l'en-tête que pendant un tour de `/site/conversation`.
- `alix_actions` ne s'écrit que si l'en-tête porte un tour valable et que le panneau est ouvert au compte d'Alix (module allumé, courtier dans la liste, porté par un seul compte admin).
- Libellés au mot près (note « textes ») : « Annuler », « Annulé », « Suivi », « Par Alix », « Prix passé de … à … ». Pour la visibilité, la note n'a pas de trace : « Masquée. », « Archivée. », « Remise en ligne. » sont proposés à Julien, pas inventés en silence (voir « Textes à valider »).
- Aucune vérification en production sur un vrai bien. Pas de ligne Versions. Aucune donnée réelle dans les tests.

## Textes à valider par Julien

- Refus d'annuler (409), sous la carte à la place d'« Annuler » : « Le prix a changé depuis. Rien n'est annulé. » (changement à la main) ; « Seule la dernière action sur ce bien s'annule. » (action plus récente).
- Traces de visibilité dans le Suivi : « Masquée. », « Archivée. », « Remise en ligne. ».

---

### Tâche 1. Le noyau : le tour du panneau marque ses appels (megga-agents, megga-multi-agents)

**Fichiers :** `noyau/app.py` (`site_conversation`), `packs/immobilier/gestion.py` (`Gestion.appel`), un petit module `noyau/panneau.py` (la `ContextVar`) ; tests `tests/test_site_conversation.py`, `tests/test_gestion_panneau.py` (nouveau).

**Interfaces :**
- `POST /site/conversation` accepte `{texte, tour?}` ; `tour` absent ou `^[0-9a-f]{32}$`, sinon 400. Réponse `{reponse, id, quand, cartes}` ; `cartes: [{genre: "bien"|"client", ref}]`, quatre au plus.
- `noyau/panneau.py` : `TOUR: ContextVar[dict | None]` (défaut `None`), `dans_le_tour(tour)` (gestionnaire de contexte qui pose `{"tour": tour, "refs": []}` et le retire), `noter_chemin(chemin)`.
- `Gestion.appel` et `Gestion.octets` : si `TOUR` est posé, en-tête `x-alix-tour: <tour>` et le chemin noté. Sinon, requête identique à aujourd'hui (même en-têtes, octet pour octet).

- [ ] Étape 1 : tests qui échouent. `tour_hors_forme_400` ; `cartes_du_tour` (un outil factice appelle `/annonces/villa-a`, `/annonces/villa-a/visibilite`, `/clients/recherches/r1`, `/resume` : `cartes = [bien villa-a, client r1]`) ; `cinq_biens_quatre_cartes` ; `whatsapp_sans_entete` (un tour par `_tour` ou `repondre_api` sans tour : la requête à la gestion n'a pas `x-alix-tour`, ses en-têtes sont ceux d'avant) ; `entete_pendant_le_tour` (même appel dans `dans_le_tour` : l'en-tête porte le tour) ; `rien_ne_fuit` (après le tour, `TOUR.get()` vaut `None`, même si le tour lève).
- [ ] Étape 2 : ils échouent.
- [ ] Étape 3 : coder.
- [ ] Étape 4 : `pytest tests/` passe en entier.
- [ ] Étape 5 : commit « Panneau d'Alix, lot 2 : le tour du panneau marque ses appels à la gestion ».

### Tâche 2. La table `alix_actions` et son écriture (fourseasonsproperties, megga-base-donnees puis megga-backend)

**Fichiers :** créer `templates/myproperties/gestion/alix-actions.mjs` ; modifier `serveur.mjs` (session d'Alix : `tour` lu de `x-alix-tour` ; `PUT /annonces/<slug>`), `actions.mjs` (`PUT …/visibilite`), `alix-panneau.mjs` (`panneauOuvertAuCompte(env, config, courtier)`) ; test `tests/gestion-alix-actions.test.mjs`, ajouté à `npm test`.

**Table (D1, liaison de la base des annonces, créée à la demande comme `notes-d1.mjs`) :**
```sql
CREATE TABLE IF NOT EXISTS alix_actions (
  id TEXT PRIMARY KEY,           -- a + 12 hex
  tour TEXT NOT NULL,            -- le tour du panneau
  message TEXT,                  -- l'id de la réponse d'Alix, posé après le tour
  compte TEXT NOT NULL,          -- le courtier
  bien TEXT NOT NULL,            -- le slug
  genre TEXT NOT NULL,           -- prix | masquer | archiver | remettre
  avant TEXT NOT NULL,           -- JSON : {prix} ou {masquee, archivee}
  apres TEXT NOT NULL,
  quand INTEGER NOT NULL,        -- ms
  annulee INTEGER                -- ms de l'annulation, ou NULL
);
CREATE INDEX IF NOT EXISTS alix_actions_bien ON alix_actions (bien, quand);
CREATE INDEX IF NOT EXISTS alix_actions_tour ON alix_actions (tour);
```

**Interfaces :** `alix-actions.mjs` exporte `noterAction(env, session, {bien, genre, avant, apres})` (n'écrit que si `session.via === "alix"`, `session.tour` valable et `panneauOuvertAuCompte`), `actionsDuTour(env, compte, tour)`, `lierMessage(env, compte, tour, message)`, `actionsDuBien(env, compte, bien)`, `actionsDesMessages(env, compte, ids)`, `annulable(action, dernieres)`.

- [ ] Étape 1 : tests qui échouent. `whatsapp_rien_de_neuf` (session Alix sans `x-alix-tour`, compte dans la liste : baisse de prix et masquage, aucune ligne, réponse identique à celle d'un module éteint) ; `tour_compte_hors_liste` (en-tête valable, compte de Greg : aucune ligne) ; `tour_ecrit` (compte de la liste : une ligne `prix`, `avant` et `apres` justes ; masquer, archiver, remettre) ; `tour_hors_forme` (en-tête mal formé : ignoré) ; `cookie_rien` (une baisse depuis la gestion à la main : aucune ligne).
- [ ] Étape 2 : ils échouent.
- [ ] Étape 3 : coder. L'écriture se fait après le succès de `modifierDepot`, jamais sur un refus.
- [ ] Étape 4 : ils passent, `npm test` en entier.
- [ ] Étape 5 : commit.

### Tâche 3. Les routes du panneau : conversation, actions, annulation (megga-backend)

**Fichiers :** `templates/myproperties/gestion/alix.mjs` (`relevantDAlix` : `/alix/actions`, `/alix/actions/<id>/annuler`) ; tests `tests/gestion-alix-actions.test.mjs`, `tests/gestion-alix-conversation.test.mjs`, `tests/gestion-alix-panneau.test.mjs`.

**Interfaces :**
- `POST /alix/conversation` : tire un tour, l'envoie (`{texte, tour}`), puis `lierMessage` et rend `{reponse, id, quand, cartes, actions}`. `cartes` complétées depuis les annonces (bien : `ref, titre, commune, prix, vignette, masquee, archivee`) et les recherches (client : `ref, nom, budget`), sans adresse ; carte inconnue retirée. `actions: [{id, genre, bien, avant, apres, annulable, annulee}]`.
- `GET /alix/conversation` : chaque message dont l'id a des actions les porte (`actions`, et la carte de leur bien).
- `GET /alix/actions?bien=<slug>` → `{lignes: [{id, genre, avant, apres, quand, annulee}]}` (pour le Suivi), du plus récent au plus ancien.
- `POST /alix/actions/<id>/annuler` : action du compte de la session seulement (404 sinon) ; 409 `{erreur}` si déjà annulée, si une action plus récente existe sur le même bien, ou si le champ n'est plus `apres` ; sinon remet `avant` par `modifierDepot` (mêmes droits, `peutModifier`), pose `annulee`, rend `{action}`.

- [ ] Étape 1 : tests qui échouent. `baisse_puis_annulation` (le prix revient, `annulee` posé, le Suivi a deux lignes) ; `seconde_action_409` ; `deux_fois_409` ; `a_la_main_409` (le prix changé par le cookie entre-temps : 409, le message le dit, rien n'est écrit) ; `autre_compte_404` ; `module_ferme_404` (compte de Greg : les deux routes 404, comme au lot 1) ; `conversation_cartes` (porte simulée qui rend des cartes : complétées, sans adresse) ; `conversation_actions` (porte simulée qui, pendant le POST, appelle la gestion en Alix avec le tour : l'action revient dans la réponse).
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : ils passent, `npm test` en entier. Étape 5 : commit.

### Tâche 4. Le panneau et le Suivi (megga-frontend)

**Fichiers :** `templates/myproperties/gestion/app/alix.js`, `app/alix.css`, `app/api.js` (deux appels) ; test `tests/gestion-navigateur.test.mjs`.

Repris de `Alix-prix.dc.html` (classes `ax-carte*`, `ax-annuler`, `ax-annule`, `ax-suivi`, `ax-trace*`) : la carte bleu glace d'un bien (vignette, titre, commune, prix) ou d'un client (initiales sur fond blanc, nom, « Jusqu’à » et le budget) sous la réponse ; le prix barré seulement sous la réponse qui annonce la baisse, tant qu'elle est la dernière action du bien, non annulée ; « Annuler » sous la dernière action d'un bien, « Annulé » ensuite ; le refus 409 dit à sa place ; la carte d'un bien ouvre sa fiche, panneau ouvert. Dans la fiche d'un bien, le bloc « Suivi » (étoile « Par Alix », texte, date), posé par `alix.js` seulement s'il a au moins une ligne, relu après une annulation.

- [ ] Étape 1 : test navigateur qui échoue (porte simulée qui écrit dans la gestion en Alix avec le tour) : « Baisse le prix… », puis « oui » ; la carte montre le nouveau prix et l'ancien barré ; « Annuler » remet le prix, « Annulé » s'affiche ; la fiche du bien montre « Suivi » et deux lignes « Prix passé de … à … » ; compte hors liste : fiche sans « Suivi ». En 1440×900 et 390×844.
- [ ] Étape 2 : il échoue. Étape 3 : coder. Étape 4 : `npm run test:navigateur` en entier. Étape 5 : commit.

### Tâche 5. Vérification et PR

- [ ] `npm test`, `npm run test:navigateur` ; `pytest tests/` et les tests de la porte dans megga-agents.
- [ ] Le test « le compte de Greg ne voit rien » du lot 1, étendu à la fiche d'un bien, à `/alix/actions` et à `/alix/actions/<id>/annuler`.
- [ ] La gestion servie en local, porte simulée, ouverte dans le navigateur de la session à 1440×900 et 390×844, avec un compte de la liste puis un compte hors liste.
- [ ] Deux PR en brouillon, poussées, non fusionnées, sans ligne Versions. Le worktree de megga-agents supprimé.

## Vérifications

- `npm test` a besoin de `beautifulsoup4` pour `tests/preparer-site.test.mjs` (voir le plan du lot 1).
