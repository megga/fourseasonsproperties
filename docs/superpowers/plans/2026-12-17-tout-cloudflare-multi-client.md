# Tout sur Cloudflare et multi-client : plan de mise en œuvre

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Les annonces vivent dans D1, le worker fabrique les pages des sites à la demande, et un nouveau client s'ouvre par un fichier et une commande.

**Architecture:** `gestion/depot.mjs` garde ses deux fonctions et lit ou écrit D1 selon `ANNONCES_SOURCE`. Un dossier `rendu/` de fonctions pures reprend en JavaScript la fiche et la grille des scripts Python, et se branche dans `fichier()` et `lireManifeste()` du worker, derrière les portes existantes. Tout ce qui nomme Four Seasons passe dans `clients/fourseasons/client.json`, d'où le déploiement tire un `site.mjs` par projet.

**Tech Stack:** Cloudflare Pages (worker en mode avancé), D1, R2, Cache API, Workers Cron ; Node 22 pour les scripts et les tests ; Python 3.12 et BeautifulSoup 4.15.0 comme référence du rendu jusqu'à la bascule.

**Spec:** `docs/superpowers/specs/2026-12-17-tout-cloudflare-multi-client-design.md`

## Global Constraints

- Aucune dépendance npm ajoutée : `package.json` ne garde que `playwright`.
- Les tests sont des scripts Node dans `tests/`, au style de `tests/gestion-annonces.test.mjs` (`cas(nom, ok)`, sortie en erreur s'il y a un échec), avec `fauxD1`, `fauxR2` et `fauxGithub` de `tests/gestion-faux.mjs`. Chaque nouveau test s'ajoute au script `test` de `package.json`.
- Les signatures de `lire(config, github, chemins)` et de `modifierDepot(config, github, {fichiers, attendu, modifier})` ne changent pas.
- Four Seasons allume tous les modules : aucun écran, aucune route, aucun réglage de Grégory ne change.
- Les portes de `_worker.js` ne changent pas. Seuls `fichier()`, `lireManifeste()` et la lecture des cartes masquées reçoivent une branche.
- Le rendu JavaScript est identique au rendu Python à l'octet près. Aucune normalisation dans la comparaison.
- `ANNONCES_SOURCE` vaut `git` par défaut, `RENDU` vaut `statique` par défaut : sans variable posée, le code d'aujourd'hui tourne tel quel.
- Noms, commentaires et messages de commit en français, comme le dépôt. Aucun texte visible modifié, aucun texte d'aide ajouté à un écran, jamais de « · » comme séparateur.
- Les agents ne commitent, ne poussent ni ne déploient : la session le fait. Rien ne part en production sans l'accord de Julien.
- Une ligne D1 fait moins de 2 Mo ; une requête D1 porte 100 paramètres au plus.

## Review Focus

- Un bien supprimé, masqué ou passé en privé : sa fiche rend 404 et sa carte quitte la grille à la requête suivante, même si un fichier `property/<slug>.html` traîne dans le déploiement (tâche 10).
- Deux enregistrements au même instant : sur la même annonce, l'un passe et l'autre est rejoué puis rend 409 sans rien écraser ; sur deux annonces différentes, les deux passent (tâche 2).
- D1 ne répond pas : une page déjà fabriquée dans les 24 heures est servie ; une page jamais fabriquée rend 503, jamais une page vide ni une trace d'erreur (tâche 9).
- Un texte avec `&`, `<`, `"`, `’` ou `</script>` dans un titre, une légende ou une description : même échappement que Python, et le JSON de la visionneuse reste lisible (tâche 5).
- Une annonce sans photo, sans `en`, ou avec une seule photo et une vidéo : pas de fiche pour la première, le français en repli pour la deuxième, la même photo en affiche pour la troisième (tâches 5 et 7).

- Un client sans le module `notes` appelle `/api/gestion/notes` à la main : 404, comme une route inconnue, et aucune table de notes créée dans sa base (tâche 11 bis).

L'ordre des phases : 1, 2, 3, 4. Un client qui ne prend pas le module `sites` peut ouvrir après les phases 1 et 3 et la tâche 14, sans attendre la phase 2.

---

## Phase 1 : la donnée dans D1

### Task 1: Découper et assembler le fichier des annonces

**Files:**
- Create: `templates/myproperties/gestion/annonces-d1.mjs`
- Test: `tests/annonces-d1.test.mjs`

**Interfaces:**
- Produces:
  - `SCHEMA: string[]` : les `CREATE TABLE IF NOT EXISTS` et index de la section 1 du design (`annonces`, `masquees`, `documents`, `journal`, `etat`).
  - `preparer(db): Promise<void>` : applique `SCHEMA`, pose `etat.version = "0"` s'il manque.
  - `decouper(texte: string, sites: Site[]): {annonces: Ligne[], masquees: Ligne[], reste: string}` avec `Ligne = {slug, donnee: string, resume: string, site: string, rang: number}`. `reste` est le JSON des autres clés, dans leur ordre, avec `"annonces": null` et `"masquees": null` à leur place.
  - `assembler({annonces: string[], masquees: string[], reste: string}): string` : le texte du fichier, à l'octet près de `versJson`.
  - `resumeDe(annonce: object): object` : l'annonce sans `description`, sans `en.description` ni `en.photos`, `photos` réduit à sa première entrée, plus `fichiers: {photos: string[], videos: string[], documents: string[]}` (les noms ; pour les vidéos et documents, seulement ceux sans `/` et qui ne commencent pas par `http`).
  - `siteDe(annonce: object, sites: Site[]): string` : la `cle` du premier site dont `localites` contient `annonce.localite_slug`, sinon celle du site où `localites` est `null`.
- Consumes: `Site = {cle: string, localites: string[] | null}`. Tant que la tâche 11 n'est pas faite, les tests passent `[{cle:"marbella",localites:["marbella"]},{cle:"dubai",localites:["dubai"]},{cle:"geneve",localites:null}]`.

- [ ] **Step 1: Écrire le test qui échoue**

```js
const texte = fs.readFileSync("config/myproperties-objets.json", "utf8");
const d = decouper(texte, SITES);
cas("le fichier se rend à l'octet près", assembler({ annonces: d.annonces.map((l) => l.donnee), masquees: d.masquees.map((l) => l.donnee), reste: d.reste }) === texte);
cas("une ligne par annonce, dans l'ordre", d.annonces.every((l, i) => l.rang === i) && d.annonces.length === JSON.parse(texte).annonces.length);
cas("aucune ligne ne dépasse 100 ko", [...d.annonces, ...d.masquees].every((l) => l.donnee.length < 100_000));
const r = resumeDe({ slug: "a", description: ["x"], photos: [["a-01.jpg", "l1"], ["a-02.jpg", "l2"]], videos: [["a.mp4", ""], ["https://x/y", ""]], en: { titre: "T", description: ["y"], photos: ["c1", "c2"] } });
cas("le résumé n'a pas les textes longs", !("description" in r) && !("description" in r.en) && !("photos" in r.en) && r.photos.length === 1);
cas("le résumé garde tous les noms de fichiers", r.fichiers.photos.join() === "a-01.jpg,a-02.jpg" && r.fichiers.videos.join() === "a.mp4");
cas("Marbella, Dubaï, puis le reste", siteDe({ localite_slug: "marbella" }, SITES) === "marbella" && siteDe({ localite_slug: "cologny" }, SITES) === "geneve");
```

- [ ] **Step 2: Lancer `node tests/annonces-d1.test.mjs`** : échoue sur l'import absent.
- [ ] **Step 3: Écrire `annonces-d1.mjs`.** `decouper` garde pour `donnee` le texte que `JSON.stringify(annonce, null, 2)` rend, réindenté de quatre espaces par `assembler` ; le test d'identité tranche la mise en forme.
- [ ] **Step 4: Relancer le test** : tout passe.
- [ ] **Step 5: Commit** `annonces-d1 : le fichier découpé en lignes, rendu à l'octet près`

### Task 2: Lire et écrire D1 sans rien perdre

**Files:**
- Modify: `templates/myproperties/gestion/annonces-d1.mjs`
- Test: `tests/annonces-d1.test.mjs`

**Interfaces:**
- Consumes: tâche 1.
- Produces:
  - `chargerD1(db, textes: {[chemin]: string}, sites): Promise<{annonces: number}>` : vide les tables et y range les textes (le fichier des annonces découpé, les autres dans `documents`). Sert à l'import et aux tests.
  - `lireD1(db, chemins: string[]): Promise<{tete: string, shas: {[chemin]: string}, textes: {[chemin]: string}, versions: object}>`. `tete` et le `sha` du fichier des annonces valent `"d" + etat.version` ; le `sha` d'un autre fichier vaut `"d" + sa version`. Un chemin absent lève `"<chemin> absent de la base"`.
  - `ecrireD1(db, {etat, fichiers: {[chemin]: string}, message, auteur, sites, quand}): Promise<{ok: boolean, conflit?: boolean, shas?: object}>`. `etat` est ce que `lireD1` a rendu. Un seul `db.batch()` : les annonces changées, ajoutées, retirées ou déplacées (comparaison des textes `donnee` et des rangs), les documents changés, une ligne de journal par annonce touchée (`avant`, `apres`), `etat.version + 1`. Chaque `UPDATE` et `DELETE`, sur une annonce comme sur un document, porte `WHERE version = ?` avec la version lue dans `etat.versions`. Une annonce ajoutée échoue si son slug existe déjà. Zéro ligne touchée par une instruction conditionnelle rend `{ok: false, conflit: true}` et rien n'est écrit.

- [ ] **Step 1: Écrire les tests qui échouent**

```js
const db = await fauxD1(); await preparer(db);
await chargerD1(db, { [CHEMIN_DONNEES]: texte, [CHEMIN_R2]: "a.jpg\n" }, SITES);
const e1 = await lireD1(db, [CHEMIN_DONNEES, CHEMIN_R2]);
cas("lu comme écrit, à l'octet près", e1.textes[CHEMIN_DONNEES] === texte && e1.textes[CHEMIN_R2] === "a.jpg\n");
const change = (t, slug, prix) => { const d = JSON.parse(t); d.annonces.find((a) => a.slug === slug).prix = prix; return versJson(d); };
const [s1, s2] = JSON.parse(texte).annonces.map((a) => a.slug);
const r = await ecrireD1(db, { etat: e1, fichiers: { [CHEMIN_DONNEES]: change(texte, s1, "CHF 1.-") }, message: "prix", auteur: { name: "G" }, sites: SITES, quand: 1 });
cas("une seule ligne réécrite", r.ok && (await db.prepare("SELECT COUNT(*) n FROM annonces WHERE version > 1").first()).n === 1);
cas("le journal garde l'avant et l'après", (await db.prepare("SELECT slug, message FROM journal").first()).slug === s1);
cas("la version avance d'un cran", (await lireD1(db, [CHEMIN_DONNEES])).tete === "d" + (Number(e1.tete.slice(1)) + 1));
// Deux écritures parties du même état.
const e2 = await lireD1(db, [CHEMIN_DONNEES]);
const a = await ecrireD1(db, { etat: e2, fichiers: { [CHEMIN_DONNEES]: change(e2.textes[CHEMIN_DONNEES], s1, "CHF 2.-") }, message: "a", auteur: {}, sites: SITES, quand: 2 });
const b = await ecrireD1(db, { etat: e2, fichiers: { [CHEMIN_DONNEES]: change(e2.textes[CHEMIN_DONNEES], s1, "CHF 3.-") }, message: "b", auteur: {}, sites: SITES, quand: 3 });
cas("même annonce : la seconde est en conflit, rien d'écrasé", a.ok && !b.ok && b.conflit && (await lireD1(db, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES].includes("CHF 2.-"));
const e3 = await lireD1(db, [CHEMIN_DONNEES]);
const c = await ecrireD1(db, { etat: e3, fichiers: { [CHEMIN_DONNEES]: change(e3.textes[CHEMIN_DONNEES], s1, "CHF 4.-") }, message: "c", auteur: {}, sites: SITES, quand: 4 });
const d2 = await ecrireD1(db, { etat: e3, fichiers: { [CHEMIN_DONNEES]: change(e3.textes[CHEMIN_DONNEES], s2, "CHF 5.-") }, message: "d", auteur: {}, sites: SITES, quand: 5 });
const fin = (await lireD1(db, [CHEMIN_DONNEES])).textes[CHEMIN_DONNEES];
cas("deux annonces différentes : les deux passent", c.ok && d2.ok && fin.includes("CHF 4.-") && fin.includes("CHF 5.-"));
```

Ajouter, sur le même modèle : une annonce supprimée avec `photos-r2.txt` modifié dans le même appel (les deux écrits ou aucun) ; une annonce déplacée d'`annonces` vers `masquees` ; une annonce ajoutée en tête (les rangs suivent, le texte relu est identique au texte écrit) ; un lot de 150 annonces changées (au-delà de 100 paramètres par requête).

- [ ] **Step 2: Lancer le test** : échoue.
- [ ] **Step 3: Écrire `chargerD1`, `lireD1`, `ecrireD1`.** Le texte relu après une écriture doit être identique au texte passé dans `fichiers` : chaque test d'écriture le vérifie.
- [ ] **Step 4: Relancer** : tout passe.
- [ ] **Step 5: Commit** `annonces-d1 : lecture et écriture par ligne, sous condition de version`

### Task 3: `depot.mjs` sur D1, l'import et l'export de transition

**Files:**
- Modify: `templates/myproperties/gestion/depot.mjs`, `templates/myproperties/gestion/serveur.mjs` (la configuration, ligne 198, et deux routes), `tests/gestion-faux.mjs`
- Test: `tests/gestion-annonces.test.mjs`, `tests/gestion.test.mjs`

**Interfaces:**
- Consumes: `lireD1`, `ecrireD1`, `chargerD1`, `preparer` (tâches 1 et 2).
- Produces:
  - `config.source: "git" | "d1"` (`env.ANNONCES_SOURCE`), `config.db` (`env.ANNONCES`), `config.exportGit: boolean` (`env.ANNONCES_EXPORT_GIT === "1"`), `config.sites` (les sites du client ; la liste en dur de la tâche 1 jusqu'à la tâche 11).
  - `lire` et `modifierDepot` : avec `source === "d1"`, ils passent par `lireD1` et `ecrireD1` ; la boucle des trois essais, le 409 sur `attendu` et les messages d'erreur restent ceux d'aujourd'hui.
  - `exporterVersGit(config, github): Promise<{ok: boolean}>` : lit tous les textes de D1 et les commite par `ecrire`, message `Export D1 (version <n>)`. Appelé par `attendre()` après chaque écriture quand `exportGit` est vrai.
  - `POST /api/gestion/annonces/importer` (administrateur) : lit Git, `chargerD1`, relit par `lireD1`, répond `{identique: true, annonces: n}` ou 500 avec le premier chemin qui diffère.
  - `POST /api/gestion/export` (administrateur) : `exporterVersGit`, répond `{ok}`.

- [ ] **Step 1: Faire tourner les tests existants sur les deux sources.** Dans `tests/gestion-faux.mjs`, la fabrique de l'environnement de test accepte `source: "d1"` : elle crée un `fauxD1`, le prépare et le charge depuis `donneesDeTest`. `tests/gestion-annonces.test.mjs` et `tests/gestion.test.mjs` rejouent tous leurs cas une seconde fois avec `SOURCE=d1` (variable d'environnement lue en tête de fichier). `package.json` les lance deux fois.
- [ ] **Step 2: Ajouter les cas propres à D1**

```js
cas("importer rend l'identité", (await appel("POST", "/api/gestion/annonces/importer", admin)).corps.identique === true);
cas("un non-administrateur ne peut pas importer", (await appel("POST", "/api/gestion/annonces/importer", courtier)).status === 403);
cas("avec l'export, chaque enregistrement commite l'état complet", git.commits.at(-1).fichiers[CHEMIN_DONNEES] === (await lire(config, github)).textes[CHEMIN_DONNEES]);
cas("sans l'export, aucun commit", git.commits.length === avant);
cas("attendu périmé : 409, rien d'écrit", r.statut === 409);
```

- [ ] **Step 3: Lancer** `SOURCE=d1 node tests/gestion-annonces.test.mjs` : échoue.
- [ ] **Step 4: Écrire la branche D1, les deux routes et `exporterVersGit`.**
- [ ] **Step 5: Lancer `npm test`** : tout passe, sur les deux sources.
- [ ] **Step 6: Commit** `depot : D1 comme source, import depuis Git, export de transition`

---

## Phase 2 : le rendu par le worker

### Task 4: La référence Python et la garde du rendu

**Files:**
- Create: `scripts/oracle-sites.sh`, `tests/rendu-identique.test.mjs`
- Modify: `package.json` (script `test:parite`), `.github/workflows/essais.yml`

**Interfaces:**
- Produces:
  - `bash scripts/oracle-sites.sh <dossier>` : fabrique `<dossier>/geneve`, `<dossier>/marbella`, `<dossier>/dubai` avec les commandes exactes des trois workflows (copie de `templates/myproperties`, retrait des pages de `config/myproperties-pages-retirees.json`, `myproperties-site-marbella.py --destination … --hors-ligne`, `myproperties-mise-en-ligne.py`), sans `MAPBOX_TOKEN`, et écrit `<dossier>/taux.json` (le taux gardé dans `config/`).
  - `tests/rendu-identique.test.mjs` : exporte `comparer(site, chemin, rendu: string): boolean` et affiche, au premier écart, le site, le chemin, et les 200 caractères autour du premier octet différent. Les tâches 5 à 8 y ajoutent leurs comparaisons.

- [ ] **Step 1: Écrire `oracle-sites.sh`** en lisant `deploy-myproperties.yml`, `deploy-marbella.yml` et `deploy-dubai.yml`.
- [ ] **Step 2: Vérifier** : `bash scripts/oracle-sites.sh /tmp/oracle && ls /tmp/oracle/marbella/property | wc -l` rend le nombre de biens de Marbella, et `diff` avec le dossier d'un déploiement récent ne montre aucun écart sur `index.html`.
- [ ] **Step 3: Écrire le squelette du test** : il construit l'oracle une fois, et son premier cas vérifie que chaque site a `index.html`, `en/index.html` et autant de fiches en français qu'en anglais.
- [ ] **Step 4: Ajouter `test:parite` à `package.json` et à `essais.yml`** (après l'installation de `beautifulsoup4==4.15.0`).
- [ ] **Step 5: Commit** `garde du rendu : les trois sites refaits par Python, comme référence`

### Task 5: La fiche en JavaScript

**Files:**
- Create: `templates/myproperties/rendu/fiche.mjs`
- Test: `tests/rendu-fiche.test.mjs`, `tests/rendu-identique.test.mjs`

**Interfaces:**
- Produces (reprise de `scripts/myproperties_marbella_fiche.py`, fonction pour fonction) :
  - `echappe(texte): string` : `html.escape` de Python (`&`, `<`, `>`, `"`, `'` → `&#x27;`).
  - `detail(annonce, cle, langue): string | null`, `nombre(v): string`, `separe(annonce, langue): {photos: [fichier, legende][], plans: [fichier, legende][]}`, `etage(legende): string`, `video(annonce): string | null`.
  - `carteQuartier(lieu, quartiers, langue, mapbox?): string`.
  - `corps(annonce, langue, {quartiers, autreLangue, accroche: boolean, lieu: string, mapbox?: string, domaine: string}): string` : le corps tel que BeautifulSoup le réécrit dans la page servie.

- [ ] **Step 1: Écrire les tests unitaires qui échouent**

```js
cas("937 m² → 937", nombre("937 m²") === "937" && nombre("67 m² (717 pi²)") === "67");
cas("un plan suit le nom du bien", separe({ slug: "v", photos: [["v-plan-1.jpg", "V, plan : sous-sol"], ["v-payment-plan-01.jpg", "x"]] }, "fr").plans.length === 1);
cas("Sous-sol", etage("Villa Olie, plan : sous-sol") === "Sous-sol");
cas("l'exposition se traduit", detail({ details: [["Exposition", "Sud-Ouest"]] }, "Exposition", "en") === "South-west");
cas("un tiret seul ne s'affiche pas", detail({ details: [["Parkings", "—"]] }, "Parkings", "fr") === null);
const c = corps({ ...BIEN, titre: `A & B "C" <d> l’été`, photos: [["a.jpg", `</script><b>`]] }, "fr", OPTIONS);
cas("le titre est échappé comme en Python", c.includes("A &amp; B &quot;C&quot; &lt;d&gt; l’été"));
cas("la visionneuse ne ferme pas son script", !/<script[^>]*id="fm-photos">[^]*?<\/script><b>/.test(c) && c.includes("<\\/script>"));
cas("une seule photo et une vidéo : la même photo en affiche", corps({ ...BIEN, photos: [["a.jpg", ""]], videos: [["a.mp4", ""]] }, "fr", OPTIONS).includes('poster="/images/a.jpg"'));
cas("sans anglais, le français", corps({ ...BIEN, en: undefined }, "en", OPTIONS).includes(BIEN.titre));
cas("avec un jeton, le fond Mapbox", carteQuartier("Nueva Andalucía", QUARTIERS, "fr", "pk.test").includes("api.mapbox.com"));
```

- [ ] **Step 2: Ajouter à la garde** : pour chaque site et chaque fiche, la partie de la page de l'oracle entre `<body>` et le premier `<script` de fin d'habillage est égale à `corps(...)`.
- [ ] **Step 3: Lancer les deux tests** : échouent.
- [ ] **Step 4: Écrire `fiche.mjs`.** `corps` écrit directement la forme que BeautifulSoup rend (`<img …/>`, `hidden=""`, ordre des attributs) : la garde dit laquelle.
- [ ] **Step 5: Relancer** `node tests/rendu-fiche.test.mjs && npm run test:parite` : tout passe, sur toutes les fiches des trois sites, dans les deux langues.
- [ ] **Step 6: Commit** `rendu : la fiche d'un bien, identique à Python`

### Task 6: Le tri et la carte de la grille

**Files:**
- Create: `templates/myproperties/rendu/tri.mjs`, `templates/myproperties/rendu/carte.mjs`
- Test: `tests/sites-grille.test.mjs` (il compare déjà Python à des valeurs attendues : y ajouter le JavaScript), `tests/rendu-identique.test.mjs`

**Interfaces:**
- Produces:
  - `tri.mjs` (reprise de `scripts/myproperties_tri.py`) : `attributs(annonce, rang): string`, `cherche(...morceaux): string`, `typesDe(annonces)`, `transactionsDe(annonces)`, `barre(langue, devise, types, transactions): string`, `prixDe(annonce): number | null`.
  - `carte.mjs` : `valeur(annonce, cle, langue): string | null`, `lieu(annonce, site): string` (`site.lieu` vaut `"commune"` ou `"quartier"`), `parPrix(biens): [rang, annonce][]`, `rangsRecents(annonces, masquees): Map<slug, number>` (le `_recent` de `objets()`), `carte(annonce, langue, site, rang, place): string`.
- Consumes: `echappe`, `nombre` de `fiche.mjs`. La carte se rend à partir d'un `resume` (tâche 1) aussi bien que d'une annonce entière.

- [ ] **Step 1: Dans `tests/sites-grille.test.mjs`, comparer le JavaScript à Python** : pour les `BIENS` du test, `barre`, `attributs`, `cherche` et `transactionsDe` rendent le même texte que le module Python.
- [ ] **Step 2: Ajouter à la garde** : pour chaque site et chaque langue, chaque `<a class="mb-carte"…</a>` de l'accueil de l'oracle, dans l'ordre, est égal à `carte(resumeDe(annonce), …)` rangé par `parPrix`.
- [ ] **Step 3: Lancer** : échouent.
- [ ] **Step 4: Écrire `tri.mjs` et `carte.mjs`.**
- [ ] **Step 5: Relancer** : tout passe.
- [ ] **Step 6: Commit** `rendu : la carte, le tri et la recherche de la grille`

### Task 7: L'en-tête, les habillages et la page entière

**Files:**
- Create: `templates/myproperties/rendu/tete.mjs`, `templates/myproperties/rendu/page.mjs`, `scripts/habillages.mjs`, `templates/myproperties/rendu/habillage/{fiche,accueil}.{fr,en}.html`
- Test: `tests/rendu-identique.test.mjs`, `tests/rendu-page.test.mjs`

**Interfaces:**
- Consumes: `corps`, `carte`, `parPrix`, `barre`, `typesDe`, `transactionsDe` ; `SiteRendu = {cle, domaine, devise, lieu, chiffres: string[], accroche: boolean, carte_quartier: boolean, titre, h1, phrase, bienvenue, logo, taux: object, quartiers: object, mapbox?: string, nomClient: string}`.
- Produces:
  - `tete(annonce, langue, site): {titre, description, canonique, alternats: {fr, en}, image}` : titre `"<titre>, <localite> - <nomClient>"`, description l'accroche, image la première photo en adresse absolue.
  - `biensDuSite(annonces, site): annonce[]` : la règle de `biens_du_site()` (site où `localites` est `null` : tout bien avec photos, privés compris ; autres sites : avec photos et non privés).
  - `pageFiche(habillage: string, annonce, langue, site): string`, `pageAccueil(habillage: string, biens, langue, site): string`.
  - `node scripts/habillages.mjs <dossier-oracle>` : écrit les quatre habillages ; échoue en nommant le premier écart si les trois sites ne se ramènent pas au même fichier une fois les marques posées.

- [ ] **Step 1: Ajouter à la garde** : `pageFiche` et `pageAccueil` sont égales, à l'octet près, à chaque fichier de l'oracle (accueil et fiches, deux langues, trois sites), empreintes `?v=` comprises (lues dans l'oracle et passées au rendu).
- [ ] **Step 2: Écrire `tests/rendu-page.test.mjs`**

```js
cas("sans photo, pas de fiche", !biensDuSite([{ slug: "a", localite_slug: "cologny", photos: [] }], GENEVE).length);
cas("un mandat privé a sa fiche à Genève, pas à Marbella", biensDuSite([PRIVE_GE], GENEVE).length === 1 && !biensDuSite([PRIVE_MB], MARBELLA).length);
cas("un mandat privé n'a pas de carte", !pageAccueil(H, [PRIVE_GE, PUBLIC_GE], "fr", GENEVE).includes(PRIVE_GE.slug));
cas("le titre de l'onglet", tete(PUBLIC_GE, "fr", GENEVE).titre === `${PUBLIC_GE.titre}, ${PUBLIC_GE.localite} - Four Seasons Properties`);
cas("aucune marque oubliée", !/\{\{/.test(pageFiche(H_FICHE, PUBLIC_GE, "en", GENEVE)));
```

- [ ] **Step 3: Lancer** : échouent.
- [ ] **Step 4: Écrire `habillages.mjs`, le lancer sur l'oracle, commiter les quatre fichiers ; écrire `tete.mjs` et `page.mjs`.**
- [ ] **Step 5: Relancer** `npm run test:parite` : toutes les pages des trois sites sont identiques.
- [ ] **Step 6: Commit** `rendu : la page entière, habillage et en-tête compris`

### Task 8: Le taux, le plan du site, le manifeste et les cartes masquées

**Files:**
- Create: `templates/myproperties/rendu/devises.mjs`
- Modify: `templates/myproperties/rendu/page.mjs`
- Test: `tests/rendu-identique.test.mjs`, `tests/rendu-page.test.mjs`

**Interfaces:**
- Produces:
  - `devises.mjs` (reprise de `scripts/myproperties_devises.py`) : `lireBce(xml: string): {USD: number, CHF: number}`, `attributsTaux(devise, taux): object` (les attributs posés sur `<html>`).
  - `planDuSite(biens, site): string`, `manifeste(resumes, masquees): {photos, cartes, videos, documents}` (la règle de `biens_par_photo()`, clés triées), `cartesCachees(masquees, site): {fr: {[slug]: string}, en: {…}}` (la règle de `biens_caches()` et `cartes_cachees()`).

- [ ] **Step 1: Ajouter à la garde** : `planDuSite`, `JSON.stringify(manifeste(...))` et `cartesCachees` sont égaux à `sitemap.xml`, `cadenas/biens.json` et `cadenas/cartes.json` de l'oracle, pour chaque site.
- [ ] **Step 2: Test unitaire** : `lireBce` sur un extrait du XML de la BCE rend les deux taux ; un XML sans `CHF` lève une erreur.
- [ ] **Step 3: Lancer** : échouent. **Step 4: Écrire.** **Step 5: Relancer** : tout passe.
- [ ] **Step 6: Commit** `rendu : plan du site, manifeste des accès, cartes masquées, taux`

### Task 9: Lire D1 et répondre, avec cache et repli

**Files:**
- Create: `templates/myproperties/rendu/source.mjs`, `templates/myproperties/rendu/servir.mjs`
- Test: `tests/rendu-servir.test.mjs`

**Interfaces:**
- Consumes: tâches 1, 5 à 8.
- Produces:
  - `versionDe(db): Promise<number>` : `etat.version`, gardée 2 secondes par isolat.
  - `annonceDuSite(db, site, slug): Promise<object | null>`, `resumesDuSite(db, site): Promise<{annonces: object[], masquees: object[]}>`, `tauxDe(db): Promise<object>`. Le jeton de la carte se lit dans `env.MAPBOX_TOKEN` (jeton public `pk.…` seulement, sinon ignoré).
  - `servirPage(request, env, url, site, {cache = caches.default, habillages}): Promise<Response | null>` : répond pour `/`, `/en/`, `/property/<slug>`, `/en/property/<slug>`, `/sitemap.xml` ; `null` pour tout autre chemin. Une fiche hors de `biensDuSite` rend `Response` 404 marquée `x-rendu: absent` (le worker y met sa page 404). En-têtes : `Content-Type: text/html; charset=utf-8`, `Cache-Control: public, max-age=0, must-revalidate`, `ETag: "d<version>"`.
  - `manifesteDe(db, site): Promise<object>` et `cartesCacheesDe(db, site)`, gardés par version.
  - Clés de cache : `https://rendu/<site.cle>/<version><chemin>` et `https://rendu/<site.cle>/dernier<chemin>` (24 heures).

- [ ] **Step 1: Écrire les tests qui échouent** (un `fauxD1` chargé, un faux cache `{match, put}` sur une `Map`)

```js
const r1 = await servirPage(req("/property/" + S), env, url("/property/" + S), GENEVE, opts);
cas("la fiche est servie", r1.status === 200 && (await r1.text()).includes("<h1"));
cas("la seconde requête ne relit pas l'annonce", lecturesDonnee() === 1);
await ecrire(prix(S, "CHF 9.-"));
cas("après une écriture, la page suit", (await (await servirPage(req("/property/" + S), env, url("/property/" + S), GENEVE, opts)).text()).includes("CHF 9.-"));
await ecrire(supprime(S));
const r404 = await servirPage(req("/property/" + S), env, url("/property/" + S), GENEVE, opts);
cas("un bien supprimé rend 404, pas la page en cache", r404.status === 404 && r404.headers.get("x-rendu") === "absent");
cas("et sa carte quitte la grille", !(await (await servirPage(req("/"), env, url("/"), GENEVE, opts)).text()).includes(S));
env.ANNONCES = enPanne();
cas("D1 en panne : la dernière page fabriquée", (await servirPage(req("/"), env, url("/"), GENEVE, opts)).status === 200);
cas("D1 en panne, page jamais fabriquée : 503 sans détail", (await servirPage(req("/property/jamais-vue"), env, url("/property/jamais-vue"), GENEVE, opts)).status === 503);
cas("un autre chemin n'est pas pour le rendu", await servirPage(req("/css/x.css"), env, url("/css/x.css"), GENEVE, opts) === null);
cas("la grille ne lit jamais donnee", !requetes().some((q) => /donnee/.test(q) && /site = /.test(q)));
```

- [ ] **Step 2: Lancer** : échouent. **Step 3: Écrire `source.mjs` et `servir.mjs`.** **Step 4: Relancer** : tout passe.
- [ ] **Step 5: Commit** `rendu : les pages servies depuis D1, en cache par version`

### Task 10: Brancher le rendu dans le worker

**Files:**
- Modify: `templates/myproperties/_worker.js` (`fichier()` ligne 890, `lireManifeste()` ligne 616, le refus de `/rendu/`), `templates/myproperties/gestion/cadenas.mjs` (la lecture de `cadenas/cartes.json`)
- Test: `tests/myproperties-worker.test.mjs`, `tests/cadenas.test.mjs`, `tests/verrou.test.mjs`

**Interfaces:**
- Consumes: `servirPage`, `manifesteDe`, `cartesCacheesDe` (tâche 9).
- Produces: avec `env.RENDU === "d1"`, `fichier()` appelle d'abord `servirPage` ; une réponse `x-rendu: absent` devient `pageIntrouvable(env, url)`. `lireManifeste()` et le cadenas lisent D1. `/rendu/…` rend 404 comme `/cadenas/`.

- [ ] **Step 1: Rejouer les tests du worker sur les deux rendus.** `tests/myproperties-worker.test.mjs`, `tests/cadenas.test.mjs` et `tests/verrou.test.mjs` tournent une seconde fois avec `RENDU=d1` (la fabrique du site de test charge un `fauxD1`). Les portes doivent répondre pareil.
- [ ] **Step 2: Ajouter les cas**

```js
cas("un fichier property/x.html resté dans le déploiement n'est jamais servi", (await site("/property/bien-supprime", { RENDU: "d1", assets: { "/property/bien-supprime.html": "vieux" } })).status === 404);
cas("un bien passé en privé demande son mot de passe à la requête suivante", (await site("/property/" + S, d1Apres(passeEnPrive(S)))).status === 401);
cas("un bien masqué par le cadenas rend 404", (await site("/property/" + S, d1AvecCache(S))).status === 404);
cas("/rendu/ ne se sert pas", (await site("/rendu/fiche.mjs", {})).status === 404);
cas("sans la variable, rien ne change", (await site("/", {})).headers.get("x-rendu") === null);
```

- [ ] **Step 3: Lancer** : échouent. **Step 4: Écrire les trois branches.** **Step 5: Lancer `npm test`** : tout passe sur les deux rendus.
- [ ] **Step 6: Commit** `worker : les pages des sites fabriquées depuis D1, derrière les mêmes portes`

---

## Phase 3 : le client dans un fichier

### Task 11: `client.json` et `site.mjs`

**Files:**
- Create: `clients/fourseasons/client.json`, `scripts/site-config.mjs`, `templates/myproperties/site.mjs` (celui de Four Seasons Genève, commité)
- Modify: `templates/myproperties/_worker.js` (lignes 150-191), `gestion/serveur.mjs` (198, 359), `gestion/cadenas.mjs` (237), `gestion/fiche.mjs` (87), `gestion/annonces.mjs` (451), `gestion/traduction.mjs` (22, 34), `gestion/personnes.mjs` (199-200), `gestion/demandes.mjs` (86), `gestion/vitrine.mjs` (386), `gestion/app/fenetres.js` (328), `gestion/app/socle.js` (29), `scripts/myproperties-site-marbella.py` (`ouvre_le_worker`, `DESTINATIONS`)
- Test: `tests/client.test.mjs`

**Interfaces:**
- Produces:
  - `clients/<cle>/client.json`, champs de la section 5 du design.
  - `node scripts/site-config.mjs <client> <site> <dossier>` : valide le fichier (erreur nommant le champ manquant), écrit `<dossier>/site.mjs` (`export const CLIENT = {…}; export const SITE = {…};`, `SITE` portant ce que `SiteRendu` de la tâche 7 demande) et `<dossier>/gestion/client.json` (`{nom, sites: [{cle, domaine}]}`). Les quartiers d'un site (`config/myproperties-<site>-quartiers.json` aujourd'hui) passent dans `clients/<cle>/quartiers-<site>.json` et entrent dans `SITE.quartiers`.
  - Le worker lit `SITE.public`, `SITE.gestion`, `SITE.porte`, `SITE.domaine`, `SITE.anciens_domaines`, `CLIENT.gestion.hote` à la place de ses constantes ; `config.sites = CLIENT.sites` remplace la liste en dur de la tâche 3.
  - `siteRenduDe(env)` de `_worker.js` rend le `SITE` de `site.mjs` au lieu de `null`.
  - `client.json` porte le drapeau `mapbox` de chaque site : vrai seulement pour Marbella, comme `DESTINATIONS`.

- [ ] **Step 1: Écrire le test qui échoue**

```js
cas("le fichier de Four Seasons est valide", valider(lireClient("fourseasons")).length === 0);
cas("un champ manquant est nommé", valider({ cle: "x", sites: [{ cle: "a" }] }).includes("sites[0].domaine"));
cas("site.mjs de Genève : fermé, avec sa gestion", SITE_GE.public === false && SITE_GE.gestion === true);
cas("site.mjs de Marbella : public, sans gestion, sa porte", SITE_MB.public === true && SITE_MB.gestion === false && SITE_MB.porte === true);
cas("le site.mjs commité est celui de Genève", fs.readFileSync("templates/myproperties/site.mjs", "utf8") === genere("fourseasons", "geneve"));
const reste = execSync(`grep -rnE "fourseasons|fspgeneva|fspmarbella|fspdubai|Four Seasons" templates/myproperties/_worker.js templates/myproperties/gestion --include=*.mjs --include=*.js | grep -vE ":\\s*(//|\\*)" | grep -v site.mjs || true`).toString();
cas("plus aucun nom de client dans le code", reste.trim() === "");
const d1 = await site("/", { RENDU: "d1", d1: fauxD1Charge });
cas("avec RENDU=d1 et un D1 de test, / sert le rendu D1", d1.status === 200 && d1.headers.get("etag")?.startsWith('"d'));
```

- [ ] **Step 2: Lancer** : échoue. **Step 3: Écrire le fichier du client, le script, et remplacer chaque constante.** Dans `myproperties-site-marbella.py`, `DESTINATIONS` se lit dans `client.json` et `ouvre_le_worker()` appelle `site-config.mjs` : la référence Python et le worker partagent la même source.
- [ ] **Step 4: Lancer `npm test && npm run test:parite`** : tout passe, pages identiques.
- [ ] **Step 5: Commit** `client : Four Seasons décrit dans clients/fourseasons/client.json`

### Task 11 bis: Les modules

**Files:**
- Create: `templates/myproperties/gestion/modules.mjs`, `templates/myproperties/gestion/modules/LISEZMOI.md`
- Modify: `templates/myproperties/gestion/serveur.mjs` (`api()`, ligne 272, et `relevantDeLaGestion`), `gestion/app/vues.js` (le menu, lignes 15-28, et la barre du bas), `gestion/index.html` (les balises `<script>`, lignes 44-61), `scripts/site-config.mjs`, `clients/fourseasons/client.json`
- Test: `tests/modules.test.mjs`, `tests/gestion-navigateur.test.mjs`

**Interfaces:**
- Consumes: `CLIENT` de `site.mjs` (tâche 11), avec `CLIENT.modules: string[]`.
- Produces:
  - `MODULES: {[nom]: {routes: RegExp[], scripts: string[], menu: string[], demande: string[]}}` pour `biens`, `sites`, `contacts`, `match`, `notes`, `dictee`, `fiche-pdf`, `alix`, et `SOCLE: {routes, scripts}`. Chaque route de `api()` et chaque script de `index.html` appartient au socle ou à un seul module.
  - `moduleDe(route: string): string | null` (`null` pour le socle), `allumes(client): Set<string>`, `validerModules(noms: string[]): string[]` (les erreurs : module inconnu, dépendance éteinte).
  - `api()` rend `json({erreur: "Introuvable."}, 404)` pour la route d'un module éteint, avant de lire le corps de la requête.
  - `gestion/client.json` (tâche 11) gagne `modules` ; `site-config.mjs` écrit dans `gestion/index.html` les seuls scripts du socle et des modules allumés, dans l'ordre d'aujourd'hui. Le menu et la barre du bas ne rendent que les entrées des modules allumés.
  - Un module ajouté plus tard se range dans `gestion/modules/<nom>/` (`serveur.mjs` exportant `routes(request, env, config, session)`, `ecran.js`), décrit dans `LISEZMOI.md`.

- [ ] **Step 1: Écrire les tests qui échouent**

```js
const routes = routesDeLApi();   // toutes les routes que api() reconnaît, relevées dans serveur.mjs
cas("chaque route a un propriétaire, un seul", routes.every((r) => proprietaires(r).length === 1));
cas("chaque script de l'application aussi", scriptsDIndex().every((s) => proprietairesDuScript(s).length === 1));
cas("Four Seasons allume tout", allumes(lireClient("fourseasons")).size === Object.keys(MODULES).length);
cas("match sans biens est refusé", validerModules(["match"]).some((e) => e.includes("biens")));
cas("un module inconnu est refusé", validerModules(["biens", "inconnu"]).length === 1);
const sansNotes = { modules: ["biens", "contacts"] };
cas("module éteint : 404", (await appel("GET", "/api/gestion/notes", courtier, sansNotes)).status === 404);
cas("module éteint : 404 aussi en écriture, sans rien lire", (await appel("POST", "/api/gestion/notes", courtier, sansNotes, "{cassé")).status === 404);
cas("module éteint : aucune table créée", !(await tables(db)).some((t) => t.startsWith("notes")));
cas("le socle répond toujours", (await appel("GET", "/api/gestion/acces", courtier, sansNotes)).status !== 404 || !MODULES.sites.routes.some((x) => x.test("/acces")));
cas("ses scripts ne sont pas envoyés", !indexGenere(sansNotes).includes("app/notes.js") && indexGenere(sansNotes).includes("app/vues.js"));
cas("Four Seasons : index.html inchangé", indexGenere(lireClient("fourseasons")) === fs.readFileSync("templates/myproperties/gestion/index.html", "utf8"));
```

Dans `tests/gestion-navigateur.test.mjs` : avec tous les modules, le menu a les mêmes entrées qu'avant ; avec `["biens", "contacts"]`, il n'a ni Match, ni Notes, ni Alix, ni Accès, l'application s'ouvre sans erreur dans la console, et la barre du bas ne montre pas « Activité ».

- [ ] **Step 2: Lancer** : échouent.
- [ ] **Step 3: Écrire le registre en relevant chaque route de `api()` et chaque script, puis les trois branchements.** Un script qu'un autre appelle sans garde (par exemple `navNotes` dans `vues.js`) reçoit une garde sur le module, pas un déplacement.
- [ ] **Step 4: Lancer `npm test && npm run test:navigateur`** : tout passe.
- [ ] **Step 5: Commit** `modules : chaque client allume les siens, le reste répond 404`

### Task 12: Préparer un déploiement sans Python, et un seul workflow

**Files:**
- Create: `scripts/preparer-site.mjs`, `.github/workflows/deploy-client.yml`
- Delete (à la bascule, tâche 16) : `deploy-myproperties.yml`, `deploy-marbella.yml`, `deploy-dubai.yml`
- Test: `tests/preparer-site.test.mjs`

**Interfaces:**
- Consumes: `site-config.mjs`, les habillages.
- Produces:
  - `node scripts/preparer-site.mjs <client> <site> <dossier>` : copie `_worker.js`, `gestion/` (seulement les `.mjs` si `SITE.gestion` est faux), `rendu/`, `css/`, `js/`, `fonts/`, `images/charte/` (avec l'aperçu du site, `SITE.apercu`, copié en `images/charte/apercu.jpg`), les pages 401 et 404 déjà nettoyées, puis `clients/<client>/statique/` par-dessus ; pour Four Seasons seulement (`client.statique_herite`), `templates/myproperties/images`. Écrit `site.mjs`, `gestion/client.json`, `rendu/empreintes.json` (`sha256` sur 10 caractères de chaque feuille et script, comme `versionne()`). Ne copie ni `index.html`, ni `property/`, ni `cadenas/`, ni `en/`.
  - `deploy-client.yml` : une matrice tirée de `clients/*/client.json` (un job par site), déclenchée sur `templates/**`, `clients/**`, `scripts/**`, jamais sur `config/**`. Chaque job lance `npm test`, `preparer-site.mjs`, puis `wrangler pages deploy --project-name=<SITE.projet>`.

- [ ] **Step 1: Écrire le test qui échoue**

```js
const d = preparer("fourseasons", "marbella");
cas("aucune page d'annonce dans le déploiement", !existe(d, "index.html") && !existe(d, "property") && !existe(d, "cadenas"));
cas("un site sans gestion n'a que ses modules", liste(d, "gestion").every((f) => f.endsWith(".mjs")));
cas("les feuilles et scripts que les habillages citent sont là", citesParLesHabillages(d).every((f) => existe(d, f)));
cas("un autre client ne reçoit aucune photo de Four Seasons", !existe(preparer("exemple", "site"), "images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg") && liste(preparer("exemple", "site"), "images").every((f) => f.startsWith("charte")));
cas("aucune trace du gabarit d'origine", !contient(d, "web" + "flow"));
```

- [ ] **Step 2: Lancer** : échoue. **Step 3: Écrire `preparer-site.mjs` et le workflow.** Les pages 401 et 404 nettoyées se tirent une fois de l'oracle vers `templates/myproperties/rendu/habillage/` (les ajouter à `habillages.mjs`).
- [ ] **Step 4: Relancer** : passe. Puis servir le dossier préparé de chaque site avec `wrangler pages dev` et un D1 local chargé, et comparer `/`, `/en/` et trois fiches à l'oracle avec `curl` : identiques.
- [ ] **Step 5: Commit** `déploiement : un dossier préparé par client et par site, sans Python`

### Task 13: Ouvrir un client

**Files:**
- Create: `scripts/nouveau-client.mjs`, `clients/exemple/client.json`, `clients/exemple/statique/css/couleurs.css`, `docs/nouveau-client.md`
- Test: `tests/nouveau-client.test.mjs`

**Interfaces:**
- Consumes: `valider` (tâche 11), `SCHEMA` (tâche 1).
- Produces: `node scripts/nouveau-client.mjs <cle> [--a-blanc]` : dans l'ordre, `wrangler d1 create <cle>-annonces`, `wrangler d1 create <cle>-recherches`, `wrangler r2 bucket create <cle>-photos`, un `wrangler pages project create <projet>` par site (ou un seul projet `<cle>-gestion` si `sites` est vide), l'application de `SCHEMA`, les liaisons `ANNONCES`, `RECHERCHES`, `COMPTEURS`, `PHOTOS` et les variables `ANNONCES_SOURCE=d1`, `RENDU=d1` sur chaque projet, le déploiement du Worker des tâches (tâche 14), puis la liste des secrets à poser, selon les modules allumés (`GESTION_SECRET`, `GESTION_COMPTES`, `GEMINI_API_KEY`, `MAPBOX_TOKEN` si un site a `carte_quartier`). Une ressource qui existe déjà est gardée. `--a-blanc` affiche les commandes sans les lancer.

- [ ] **Step 1: Écrire le test qui échoue**

```js
const sortie = aBlanc("exemple");
cas("les ressources portent la clé du client", ["exemple-annonces", "exemple-recherches", "exemple-photos"].every((n) => sortie.includes(n)));
cas("aucune ressource de Four Seasons n'est nommée", !/fsp-|myproperties-preview|fourseasons/.test(sortie));
cas("un projet par site", (sortie.match(/pages project create/g) || []).length === lireClient("exemple").sites.length);
cas("les secrets sont listés, jamais écrits", sortie.includes("GESTION_SECRET") && !/GESTION_SECRET=\S/.test(sortie));
cas("un client inconnu est refusé", echoue(() => aBlanc("absent")));
```

- [ ] **Step 2: Lancer** : échoue. **Step 3: Écrire le script, le client d'exemple (modules `biens`, `sites` et `contacts`, un site public, CHF, une commune) et `docs/nouveau-client.md`** : les étapes dans l'ordre, du fichier `client.json` au premier compte de gestion et au nom de domaine.
- [ ] **Step 4: Relancer** : passe.
- [ ] **Step 5: Commit** `client : un nouveau client en une commande`

---

## Phase 4 : les tâches de nuit et la bascule

### Task 14: La sauvegarde et le taux de change

**Files:**
- Create: `templates/myproperties/gestion/sauvegarde.mjs`, `workers/taches/index.mjs`, `workers/taches/wrangler.jsonc`
- Modify: `scripts/nouveau-client.mjs` (le déploiement du Worker des tâches par client, à la place de la garde qui s'arrête dès que `workers/taches/` existe), `docs/nouveau-client.md`
- Test: `tests/taches.test.mjs`

**Interfaces:**
- Consumes: `lireD1` (tâche 2), `lireBce` (tâche 8).
- Produces:
  - `sauvegarder(db, r2, quand: Date): Promise<{cle: string, octets: number, effacees: number}>` : écrit tous les textes dans `sauvegardes/annonces/AAAA-MM-JJ.json` (date de Genève) et efface les clés de plus de 90 jours.
  - `relireTaux(db, lire = fetch): Promise<{ok: boolean}>` : range le taux dans `documents` sous `taux`, sous la forme que le site lit, celle de `config/myproperties-taux.json` (`{date, EUR, AED}`) : c'est lui qui convertit le `{USD, CHF}` de la BCE. Il avance `etat.version` ; en cas d'échec, garde l'ancien taux.
  - `workers/taches` : `scheduled()` appelle `sauvegarder` à 3 h de Genève (crons `0 1 * * *` et `0 2 * * *`, l'un des deux retenu selon l'heure d'été) et `relireTaux` à `30 15 * * 1-5`.

- [ ] **Step 1: Écrire les tests qui échouent**

```js
const s = await sauvegarder(db, r2, new Date("2026-12-18T02:00:00Z"));
cas("la sauvegarde porte la date de Genève", s.cle === "sauvegardes/annonces/2026-12-18.json");
cas("elle rend le fichier à l'octet près", JSON.parse(await r2.texte(s.cle))[CHEMIN_DONNEES] === texte);
cas("après 90 jours, elle s'efface", (await sauvegarder(db, r2Avec("sauvegardes/annonces/2026-09-01.json"), new Date("2026-12-18T02:00:00Z"))).effacees === 1);
cas("un taux illisible garde l'ancien", (await relireTaux(db, async () => new Response("", { status: 500 }))).ok === false && (await tauxDe(db)).CHF === ancien.CHF);
cas("un nouveau taux rafraîchit les pages", (await versionDe(db)) === avant + 1);
// La BCE donne, pour un euro, CHF 0.9244 et USD 1.1 ; le site lit {date, EUR, AED} en francs pour une unité.
await relireTaux(db, async () => new Response(`<Cube time="2026-12-18"><Cube currency="USD" rate="1.1"/><Cube currency="CHF" rate="0.9244"/></Cube>`));
const t = await tauxDe(db);
cas("le {USD, CHF} de la BCE est converti comme config/myproperties-taux.json", Object.keys(t).sort().join() === "AED,EUR,date" && t.date === "2026-12-18" && t.EUR === 0.9244 && t.AED === Math.round(0.9244 / (1.1 * 3.6725) * 1e5) / 1e5);
```

- [ ] **Step 2: Lancer** : échouent. **Step 3: Écrire.** **Step 4: Relancer** : passent.
- [ ] **Step 5: Commit** `tâches : sauvegarde de nuit dans R2, taux BCE relu chaque jour`

### Task 15: Tirer et pousser le fichier des annonces

**Files:**
- Create: `scripts/annonces.mjs`
- Modify: `templates/myproperties/gestion/serveur.mjs` (deux routes d'administrateur)
- Test: `tests/gestion-annonces.test.mjs`

**Interfaces:**
- Produces:
  - `GET /api/gestion/annonces/fichier` : le texte du fichier et l'en-tête `x-version: d<n>`.
  - `PUT /api/gestion/annonces/fichier` avec `x-version` : passe par `modifierDepot` ; répond 409 et la liste des slugs changés entre-temps si la version a avancé sur une annonce que le fichier modifie.
  - `PUT /api/gestion/annonces/fichier?essai=1` : n'écrit rien, répond `{changements: [{slug, titre, genre: "modifiee" | "ajoutee" | "retiree" | "deplacee", champs: string[]}], conflits: string[]}`.
  - `node scripts/annonces.mjs tirer <url> <fichier>` et `pousser <url> <fichier>`, le jeton lu dans `GESTION_JETON`. `tirer` garde la version à côté du fichier (`<fichier>.version`). `pousser` appelle d'abord `?essai=1`, affiche une ligne par annonce (titre, genre, champs changés) puis le compte, et n'écrit qu'après la réponse `oui` au clavier ; `--oui` saute la question, pour un script. Sans changement, il le dit et s'arrête.

- [ ] **Step 1: Tests** : tirer puis pousser sans changement n'écrit rien ; pousser un prix modifié l'écrit et le journal dit « fichier » ; pousser après un enregistrement de la gestion sur la même annonce rend 409 et nomme le slug ; sur une autre annonce, les deux changements sont gardés. L'essai liste le slug, le titre et les champs changés (`["prix", "en.prix"]` pour un prix modifié dans les deux langues) et n'écrit rien : la version n'avance pas. `pousser` avec la réponse `non` n'écrit rien et sort en code 1 ; avec `oui`, il écrit ; un fichier qui n'est pas du JSON est refusé avant tout appel.
- [ ] **Step 2: Lancer** : échouent. **Step 3: Écrire.** **Step 4: Relancer** : passent.
- [ ] **Step 5: Commit** `annonces : le fichier tiré de D1 et repoussé, sans écraser la gestion`

### Task 16: La bascule de Four Seasons

Chaque étape attend l'accord de Julien. Les commandes de production sont lancées par la session, jamais par un agent.

- [ ] **Step 1:** `node scripts/nouveau-client.mjs fourseasons --a-blanc --bascule`, relire, puis `node scripts/nouveau-client.mjs fourseasons --bascule` : il crée `fsp-annonces` et `fsp-compteurs` et garde le reste, sans poser `RENDU` ni `ANNONCES_SOURCE`. Déployer avec `ANNONCES_SOURCE=git`.
- [ ] **Step 2:** `POST /api/gestion/annonces/importer` : attendu `{identique: true, annonces: 205}` (le compte du jour).
- [ ] **Step 3:** Hors des heures de Grégory, poser `ANNONCES_SOURCE=d1` et `ANNONCES_EXPORT_GIT=1`. Enregistrer un prix dans la gestion, vérifier la ligne du journal D1, le commit d'export et la page reconstruite, puis remettre le prix.
- [ ] **Step 4:** Comparer en production chaque page à son rendu D1. Le moyen reste à décider avec Julien en phase 4, parce que le cookie de la gestion n'atteint pas les domaines des sites. Attendu : zéro écart.
- [ ] **Step 5:** `RENDU=d1` sur Dubaï. Vérifier dans un navigateur : grille, tri, recherche, une fiche, sa visionneuse, la porte, le cadenas. Puis Marbella, puis Genève avec un mandat hors marché et un accès nominatif.
- [ ] **Step 6:** Dans la gestion, créer un bien d'essai avec deux photos, le voir en ligne en moins de 5 secondes, le masquer, le supprimer : 404 à chaque fois.
- [ ] **Step 7:** Éteindre `ANNONCES_EXPORT_GIT`. Fusionner la PR qui supprime les trois anciens workflows et active `deploy-client.yml`. Déployer `workers/taches`. Le lendemain, vérifier la sauvegarde de la nuit dans R2.
- [ ] **Step 8:** Ajouter la ligne V2.x.y à la page Versions de la gestion (Amélioration : un enregistrement paraît sur les sites en quelques secondes).
- [ ] **Step 9:** Une semaine sans retour en arrière : retirer du dépôt `config/myproperties-objets.json` et les fichiers que la gestion écrivait, figer les pages de l'oracle comme référence de la garde, et faire lire `donneesDeTest` aux tests qui ouvraient le fichier.
