# Envoyer un bien depuis Match : plan de code

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un bouton « Envoyer » dans Match envoie le bien au client par WhatsApp et dit s'il est arrivé.

**Architecture:** La gestion contrôle, garde l'état dans D1 et l'affiche. Le socle (megga-agents) compose la fiche, envoie, lit les accusés de Meta et pousse chaque état à la gestion. Une clé de 32 caractères hexadécimaux relie les deux.

**Tech Stack:** Worker Cloudflare, D1, R2, JavaScript sans framework (gestion) ; FastAPI, SQLAlchemy, Worker de la porte (socle).

**Spec:** `docs/superpowers/specs/2026-12-24-envoyer-depuis-match-design.md`

## Global Constraints

- Éteint pour tous à la livraison : ni ligne dans Versions, ni changement visible sans le module.
- L'adresse du bien ne part jamais ; commune, prix exact, surface et chambres permis.
- Aucun numéro ni nom de client dans un journal, une erreur ou un fichier du dépôt.
- Aucun essai n'envoie à Meta : l'expéditeur est simulé.
- Textes : pas de point médian, pas de tiret long, aucune phrase d'aide à l'écran.
- `ENVOIS_PAR_JOUR = 10`, compteur partagé avec les envois d'Alix.
- Clé : `/^[0-9a-f]{32}$/`. Repère et charges : `bien:<clé>`, `bien:oui:<clé>`, `bien:non:<clé>`.
- États : `en_route`, `envoye`, `remis`, `refuse`, `echec`, `incertain`. Ordre : un état ne recule jamais (`remis` après `envoye` reste `remis`).
- Motifs d'`echec` : `plafond`, `bloque`, `numero`, `fiche`, `modele`, `bien`, `meta`.

## Après le parcours UX (24.12.2026)

`specs/2026-12-24-envoyer-depuis-match-parcours.md` complète ce plan et prime sur lui pour l'écran et le numéro (section « Ce que le design et le plan doivent changer »), dans les limites de sa section « Retenu pour la première version ».

- Task 1 : `refuse` porte le motif `numero` (code 131026 de Meta, à confirmer à l'essai réel) ou `meta`. Motifs ajoutés aux refus immédiats de la route : `equipe` (numéro d'un gestionnaire) et `partenaire`.
- Task 3 : un seul lecteur de numéro côté serveur ; le `texte` affiché est renvoyé à l'envoi, 409 s'il a changé ; nouvelle clé après `refuse` ou `echec`, même clé après `en_route` ou `incertain` ; `accordWhatsapp` passe par `clientDe` ; la règle « à traiter » change aux trois endroits.
- Task 4 : le numéro est toujours dans un champ prérempli ; « Envoyer » reste actif et montre ce qui manque.

## Review Focus

- « Lu » arrive sans « remis » : l'envoi passe à `remis`.
- « Remis » arrive avant que l'appel d'envoi ait rendu la main : l'état final est `remis`.
- La réponse du socle se perd : la gestion montre `incertain`, et un second « Envoyer » reprend la même clé sans doubler.
- Le client touche deux fois « Recevoir la fiche » : une seule fiche part.
- Le numéro est saisi au format local (079…) : il devient international, ou l'aperçu le refuse.

---

### Task 1: Socle, envoyer et suivre

**Files (dépôt megga-agents) :**
- Create: `packs/immobilier/bien_au_client.py`, `tests/test_bien_au_client.py`
- Modify: `noyau/whatsapp.py`, `noyau/config.py`, `noyau/app.py`, `packs/immobilier/relations.py`, `docs/modeles-fsp.md`

**Interfaces:**
- Consumes: `fiche_du_site`, `fiches.envoyable`, `Expediteur.televerser`, `Etats`, `Gestion.appel`, `Conversations._lancer`, `numero_international`, `nomme_la_rue`, `rue_de`.
- Produces:
  - `POST /site/match` signé, corps `{cle, slug, numero, langue, variables: [2 textes], texte}` ; rend `{etat, motif}` (`motif` null sauf `echec`). Clé connue : son état, rien ne repart.
  - Le socle appelle la gestion : `POST /clients/correspondances/envoi/etat {cle, etat, motif, reponse}`, `reponse` : null, `fiche` ou `non`.
  - `Expediteur.modele(..., charges: list[str] | None = None, repere: str = "")` et `Expediteur.boutons(..., repere: str = "")`.
  - `lire_accuses(evenement, numero_id) -> list[tuple[str, str, str]]` : (clé, `remis` ou `refuse`, code d'erreur ou « »).
  - `Gestion.envoi_match: bool = False`, ajouté à `REGLAGES_EN_ESSAI`.
  - `BienAuClient(s, reseau, visiteurs)` : `envoyer(moi, corps)`, `accuse(cle, etat, code)`, `choisir(personne, role, charge)`, `echeance(maintenant)`.

État rangé dans `Etats` sous la personne du client (effacé avec elle), clé `bien_<clé>`, purgé après 35 jours.

- [ ] Essais d'abord, un par ligne :
  - `test_hors_fenetre_le_modele_part_avec_deux_charges` : `modele` reçoit `fsp_agent_bien`, quatre variables, charges `bien:oui:<clé>` et `bien:non:<clé>`, repère `bien:<clé>`.
  - `test_dans_la_fenetre_le_texte_part_avec_deux_boutons` : `boutons` reçoit `texte` et les titres « Recevoir la fiche », « Pas pour moi » ; `modele` n'est pas appelé.
  - `test_la_meme_cle_ne_part_qu_une_fois`, y compris deux appels simultanés.
  - `test_reglage_eteint_404` et `test_compte_hors_essai_404`.
  - `test_refus_avant_tout_envoi` : plafond, numéro bloqué, partenaire, gestionnaire, texte qui nomme la rue, fiche en échec ; chacun rend son motif, rien ne part.
  - `test_remis_avant_la_fin_de_l_envoi`, `test_lu_vaut_remis`, `test_un_etat_ne_recule_pas`.
  - `test_recevoir_la_fiche_une_seule_fois` : un seul `document`, réponse `fiche` poussée.
  - `test_pas_pour_moi_n_envoie_rien` : rien ne part, réponse `non` poussée.
  - `test_la_charge_d_un_autre_numero_ne_fait_rien`.
  - `test_la_gestion_en_panne_est_relancee` par `echeance`, et `test_un_envoi_coupe_devient_incertain`.
- [ ] Les voir échouer, écrire le code, les voir passer : `.venv/bin/pytest tests/test_bien_au_client.py -q`.
- [ ] Rejouer `tests/test_app.py`, `tests/test_panneau_issue_envoi.py`, `tests/test_relances_envois.py`.
- [ ] Ajouter `bien` et `bien_en` à `docs/modeles-fsp.md`, « à soumettre après relecture de Julien ». Ne pas toucher au YAML du client : le modèle n'existe pas encore chez Meta.

### Task 2: Porte, laisser passer les accusés suivis

**Files (megga-agents) :** Modify `porte/src/meta.js`, `porte/src/index.js` ; Test `porte/test/porte.test.js`

**Interfaces:** Produces la route `/site/<client>/match` (POST), par `ROUTES_PANNEAU`.

- [ ] Essais : `delivered` et `read` avec `biz_opaque_callback_data: "bien:<clé>"` rendent le numéro ; sans repère, ou avec un autre, non ; `failed` toujours ; `sent` jamais.
- [ ] Essai de la route `match` : POST relayé, GET refusé en 405, sans clé 401.
- [ ] Code, puis `node --test porte/test/porte.test.js`.

### Task 3: Gestion, route et état

**Files (fourseasonsproperties) :**
- Create: `templates/myproperties/gestion/envoi-match.mjs`, `tests/gestion-envoi-match.test.mjs`
- Modify: `modules.mjs`, `serveur.mjs`, `clients.mjs`, `recherches-d1.mjs`, `clients/fourseasons/client.json`, `package.json`

**Interfaces:**
- Consumes: `POST /site/match` (Task 1), `compteSigne`, `cleDuPanneau`, `noterEnvoi`, `noterRetour`, `synchroniser`, `chiffres`.
- Produces:
  - `GET /clients/correspondances/envoi` : `{envois: [{cle, recherche, slug, etat, motif, reponse, quand}]}`, le dernier par paire.
  - `GET /clients/correspondances/envoi?recherche=&slug=` : `{texte, telephone, accord, secours}` ; `telephone` lisible ou null, `accord` booléen, `secours` le texte pour le WhatsApp de Greg.
  - `POST /clients/correspondances/envoi {recherche, slug, telephone?, accord?}` : `{envoi, recherche}`.
  - `POST /clients/correspondances/envoi/etat` : Alix seulement.
  - Colonne `accord_whatsapp` (AAAA-MM-JJ) de `recherches`, lue dans `client.accordWhatsapp`, gardée par tout PUT.
  - Table `envois_whatsapp (cle PRIMARY KEY, recherche, slug, courtier, etat, motif, reponse, quand, maj, envoi)`.

- [ ] Essais : verrou (module éteint, liste absente, compte hors liste : 404) ; sans numéro ou sans accord 400, rien n'est appelé ; 079… devient 4179… ; prix sur demande ; un bien écarté ou hors ligne refusé ; la recherche d'un autre courtier 404 ; double appel, une seule clé ; socle muet, `incertain`, puis même clé au second essai ; `remis` inscrit une seule fois avec origine `match` et relance ; `non` note « Pas pour moi » et arrête la relance ; état d'un autre compte refusé ; état qui recule ignoré ; l'accord survit à une modification du contact.
- [ ] Code, puis `node tests/gestion-envoi-match.test.mjs`, `tests/modules.test.mjs`, `tests/gestion-clients.test.mjs`, `tests/gestion-envois.test.mjs`.

### Task 4: Gestion, le bouton et l'aperçu

**Files:** Create `app/envoi-match.js`, `app/envoi-match.css`, `tests/gestion-envoi-match-navigateur.test.mjs` ; Modify `app/match.js`, `app/api.js`, `gestion/index.html`

**Interfaces:** Consumes les routes de la Task 3. Produces `lienEnvoiMatch(p)`, rendu par `ligneClientMatch` seulement si le module est servi.

- [ ] D'après la maquette `docs/myproperties/maquette-envoi-match/`.
- [ ] Essais au navigateur, 390 et 1440 de large, clair et sombre : aperçu complet, numéro et case manquants, « Envoyer » inactif tant qu'il manque l'un des deux, double clic, états, refus avec « Ouvrir WhatsApp », Échap et retour du focus, bouton d'Alix affiché ; module fermé, l'écran d'aujourd'hui à l'identique.

### Task 5: L'ensemble

- [ ] `npm test` et les suites Python et porte touchées.
- [ ] La gestion et le socle réels ensemble, Meta simulé : envoyer, remis, « Recevoir la fiche », « Pas pour moi », refusé.
