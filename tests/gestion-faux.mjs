// Les doublures des tests de la gestion : une fausse API GitHub (API « git
// data » : branche, blobs, arbres, commits) et un faux bucket R2.
//
// La fausse API reproduit ce qui compte : un fichier se lit par son blob,
// quelle que soit sa taille ; un commit n'avance la branche que s'il part de
// son dernier commit (sinon 422) ; `bouger` simule le déploiement qui
// recommite les pages entre la lecture et l'écriture.
//
// Avec `source: "d1"`, la même donnée est aussi chargée dans un faux D1 (voir
// plus bas, « La source D1 »), et les accesseurs lisent la base.

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SCHEMA, chargerD1, lireD1, ecrireD1, assembler } from "../templates/myproperties/gestion/annonces-d1.mjs";
import { CHEMIN_DONNEES, CHEMIN_R2, CHEMINS_D1, ETAT_SHAS, SITES, versJson } from "../templates/myproperties/gestion/depot.mjs";
import { composer, lireClient } from "../scripts/site-config.mjs";

const sha1 = (texte) => crypto.createHash("sha1").update(texte).digest("hex");

// Depuis le 14.11.2026, Grégory est seul courtier dans la donnée. Les tests des droits
// (un courtier ne touche pas aux biens d'un autre) gardent deux courtières fictives, avec
// les biens qui étaient les leurs ; la vraie donnée n'en sait rien.
const DE_TEST = {
  "lea-frossard": ["perroy-propriete-vue-panoramique", "troinex-appartement-loft-deux-niveaux", "satigny-demeure-xviiie-siecle", "chamonix-triplex-vue-mont-blanc"],
  "camille-mermoud": ["geneve-appartement-de-prestige-florissant", "geneve-penthouse-duplex-rive-droite", "geneve-attique-champel", "geneve-appartement-hotel-d-angleterre", "geneve-duplex-proche-du-lac", "geneve-appartement-terrasse-petit-saconnex", "geneve-studio-champel", "geneve-attique-champel-a-louer", "geneve-duplex-champel-parc-prive", "geneve-appartement-quai-wilson", "conches-villa-contemporaine-minergie", "conches-propriete-contemporaine-bord-arve", "conches-villa-moderne-bordure-de-foret", "geneve-appartement-quai-gustave-ador"],
};
const COURTIERES = {
  "lea-frossard": { slug: "lea-frossard", nom: "Léa Frossard", fonction: "Courtière", email: "lea@fourseasonsproperties.ch", telephone: null, avatar: "equipe-gregory-lyonnet.png", communes: [], carte: "", biographie: "", en: {} },
  "camille-mermoud": { slug: "camille-mermoud", nom: "Camille Mermoud", fonction: "Courtière associée", email: "camille@fourseasonsproperties.ch", telephone: null, avatar: "equipe-gregory-lyonnet.png", communes: [], carte: "", biographie: "", en: {} },
};

// Le bien off-market des tests (20.11.2026). Les tests du mot de passe d'un mandat
// confidentiel tournaient sur un vrai bien du site : quand Greg l'a rendu public depuis la
// gestion, ils ont échoué et plus rien n'est parti en ligne. Ils ont désormais leur bien
// d'essai, que ni Greg ni Alix ne peuvent toucher.
export const BIEN_ESSAI = {
  slug: "essai-propriete-off-market",
  cle: "ESSAI",
  photos: ["/images/essai-off-market-01.jpg", "/images/essai-off-market-card.jpg"],
};

// La donnée figée des tests (tâche 16, étape 9). Les fichiers que la gestion écrivait (CHEMINS_D1) ont quitté config/ :
// les annonces vivent dans D1. Leur copie du 18.12.2026 (68ed7b00) est sous tests/reference/donnees/, la donnée des
// pages de référence de la garde du rendu (tests/reference/pages/). Le code les nomme toujours config/<nom>.
export const DONNEES_FIGEES = path.join("tests", "reference", "donnees");

/** Le texte figé d'un fichier que la gestion écrivait (« config/<nom> », CHEMIN_DONNEES par défaut), tel quel. */
export function texteFige(racine, chemin = CHEMIN_DONNEES) {
  return fs.readFileSync(path.join(racine, DONNEES_FIGEES, path.basename(chemin)), "utf8");
}

/** La donnée figée, avec les deux courtières de test, sans annonce masquée, et le bien d'essai off-market. */
export function donneesDeTest(racine) {
  const d = JSON.parse(texteFige(racine));
  for (const [slug, biens] of Object.entries(DE_TEST)) {
    if (!d.courtiers.some((c) => c.slug === slug)) d.courtiers.push(COURTIERES[slug]);
    for (const a of [...d.annonces, ...(d.masquees || [])]) if (biens.includes(a.slug)) a.courtier = slug;
  }
  // Les tests partent d'un site sans annonce masquée, quoi que Greg ait masqué en ligne.
  // Une annonce masquée ne compte dans aucune facette : la retirer ne change rien d'autre.
  delete d.masquees;
  // Un double d'une vraie annonce de Cologny, sous un autre nom, privé.
  const modele = d.annonces.find((a) => a.localite_slug === "cologny") || d.annonces[0];
  d.annonces.push({
    ...structuredClone(modele), prive: true, slug: BIEN_ESSAI.slug, cle_acces: BIEN_ESSAI.cle,
    titre: "Propriété d'essai off-market", localite: "Cologny", localite_slug: "cologny",
    adresse: "Chemin d'essai 1, 1223 Cologny", reference: "ESSA-I000", courtier: "gregory-lyonnet",
  });
  return JSON.stringify(d, null, 2) + "\n";
}

/** Écrit dans le dossier le site.mjs du site `cleSite` de Four Seasons (scripts/site-config.mjs), comme le fait le
 *  déploiement de ce site ; `modifier` reçoit SITE et peut le changer pour l'essai (une porte, un fond). */
export function ecrireSiteMjs(dossier, cleSite, modifier = null) {
  const { CLIENT, SITE } = composer(lireClient("fourseasons"), cleSite);
  if (modifier) modifier(SITE);
  fs.writeFileSync(path.join(dossier, "site.mjs"), `export const CLIENT = ${JSON.stringify(CLIENT)};\nexport const SITE = ${JSON.stringify(SITE)};\n`);
}

/** Une copie du worker et de sa gestion dont la liste protégée est le seul bien d'essai.
 *  La vraie liste suit les annonces privées de config/, que Greg change à son gré.
 *  Le site.mjs est celui du dépôt (Genève) ; avec `cleSite`, celui de ce site (ecrireSiteMjs). */
export function siteDeTest(site, biens = [{ chemin: `/property/${BIEN_ESSAI.slug}`, cle: BIEN_ESSAI.cle, photos: BIEN_ESSAI.photos }], { cleSite = null, modifier = null } = {}) {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "mp-site-"));
  fs.mkdirSync(path.join(dossier, "gestion"));
  for (const module of fs.readdirSync(path.join(site, "gestion")).filter((f) => f.endsWith(".mjs"))) {
    fs.copyFileSync(path.join(site, "gestion", module), path.join(dossier, "gestion", module));
  }
  // Le worker importe aussi le rendu (rendu/*.mjs, habillages compris).
  fs.cpSync(path.join(site, "rendu"), path.join(dossier, "rendu"), { recursive: true });
  const source = fs.readFileSync(path.join(site, "_worker.js"), "utf8");
  const copie = source.replace(/const BIENS_PROTEGES = .*?\];/s, "const BIENS_PROTEGES = " + JSON.stringify(biens) + ";");
  if (copie === source && !source.includes(JSON.stringify(biens))) throw new Error("bloc BIENS_PROTEGES introuvable dans _worker.js");
  fs.writeFileSync(path.join(dossier, "_worker.js"), copie);
  if (cleSite) ecrireSiteMjs(dossier, cleSite, modifier);
  else fs.copyFileSync(path.join(site, "site.mjs"), path.join(dossier, "site.mjs"));
  return dossier;
}

export function fauxGithub(racine, { bouger = 0, source = "git" } = {}) {
  const fichiers = {};
  for (const nom of fs.readdirSync(path.join(racine, "config"))) {
    fichiers[`config/${nom}`] = fs.readFileSync(path.join(racine, "config", nom), "utf8");
  }
  for (const chemin of CHEMINS_D1) fichiers[chemin] = texteFige(racine, chemin);
  fichiers["config/myproperties-objets.json"] = donneesDeTest(racine);
  const blobs = new Map(Object.values(fichiers).map((t) => [sha1(t), t]));
  const arbres = new Map();
  const nouveaux = new Map();
  const etat = { fichiers, tete: "c0", commits: [], refus: 0, appels: 0 };
  let n = 0;

  const repondre = (corps, status = 200) => new Response(JSON.stringify(corps), { status });
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).startsWith("https://generativelanguage.googleapis.com/")) return reponseGemini(options);
    etat.appels++;
    const u = new URL(String(url));
    const chemin = u.pathname.replace(/^\/repos\/megga\/fourseasonsproperties\//, "");
    const methode = options.method || "GET";
    const corps = options.body ? JSON.parse(options.body) : null;

    if (methode === "GET" && chemin === "git/ref/heads/main") return repondre({ object: { sha: etat.tete } });
    if (methode === "GET" && chemin === "contents/config") {
      return repondre(Object.entries(etat.fichiers).map(([p, t]) => ({ path: p, sha: sha1(t), size: t.length })));
    }
    if (methode === "GET" && chemin.startsWith("git/blobs/")) {
      const t = blobs.get(chemin.slice(10));
      return t == null ? repondre({}, 404) : repondre({ content: Buffer.from(t).toString("base64"), encoding: "base64" });
    }
    if (methode === "GET" && chemin.startsWith("git/commits/")) return repondre({ tree: { sha: "arbre-" + chemin.slice(12) } });
    if (methode === "POST" && chemin === "git/blobs") {
      const t = Buffer.from(corps.content, "base64").toString("utf8");
      blobs.set(sha1(t), t);
      return repondre({ sha: sha1(t) }, 201);
    }
    if (methode === "POST" && chemin === "git/trees") {
      const sha = "t" + ++n;
      arbres.set(sha, corps.tree);
      return repondre({ sha }, 201);
    }
    if (methode === "POST" && chemin === "git/commits") {
      const sha = "c" + ++n;
      nouveaux.set(sha, corps);
      return repondre({ sha }, 201);
    }
    if (methode === "PATCH" && chemin === "git/refs/heads/main") {
      const commit = nouveaux.get(corps.sha);
      if (etat.refus < bouger) {
        // Le déploiement a recommité les pages entre-temps : la branche a bougé.
        etat.refus++;
        etat.tete = "deploiement-" + etat.refus;
        return repondre({ message: "Update is not a fast forward" }, 422);
      }
      if (!commit || commit.parents[0] !== etat.tete || corps.force) return repondre({ message: "Update is not a fast forward" }, 422);
      for (const e of arbres.get(commit.tree)) etat.fichiers[e.path] = blobs.get(e.sha);
      etat.tete = corps.sha;
      etat.commits.push(commit);
      return repondre({ object: { sha: corps.sha } });
    }
    return repondre({ message: "Not Found" }, 404);
  };
  etat.donnees = () => JSON.parse(etat.fichiers["config/myproperties-objets.json"]);
  // Un fichier de config/ changé pour un test (une donnée fabriquée), comme par un commit fait ailleurs.
  etat.poser = (chemin, texte) => { etat.fichiers[chemin] = texte; blobs.set(sha1(texte), texte); };
  etat.r2 = () => etat.fichiers["config/myproperties-photos-r2.txt"];
  if (source !== "d1") {
    courant = null;
    return etat;
  }
  courant = sourceD1(etat);
  return courant;
}

// ── La source D1 ────────────────────────────────────────────────
//
// La donnée de fauxGithub est chargée dans un faux D1 (préparé, puis chargerD1), et
// les tests lisent la base par les mêmes accesseurs qu'en Git : donnees(), r2(),
// fichiers[…], poser(), commits. Un « commit » est une écriture réussie, refaite à
// partir des lignes de journal qu'elle a laissées (chaque écriture en laisse au moins
// une) : {message, author}. La fausse API GitHub reste sous `git`, pour l'import et
// l'export. `concurrente`, quand un test la pose, s'exécute juste avant chaque lot
// d'écriture de la gestion : une écriture faite ailleurs au même instant.

let courant = null;

/** Les liaisons de la source D1 en cours (la dernière fabriquée par fauxGithub), à mettre dans l'env du worker. */
export function liaisonsD1() {
  return courant ? { ANNONCES: courant.db, ANNONCES_SOURCE: "d1" } : {};
}

function sourceD1(git) {
  const base = baseD1();
  for (const sql of SCHEMA) base.sqlite.exec(sql);
  base.sqlite.exec("INSERT OR IGNORE INTO etat (cle, valeur) VALUES ('version', '0')");

  const version = () => base.sqlite.prepare("SELECT valeur FROM etat WHERE cle = 'version'").get().valeur;
  // chargerD1 exécute tout son lot avant sa première attente, et le lot du faux D1 est synchrone :
  // la base est donc chargée au retour, comme fauxGithub l'est. Vérifié par le compteur.
  const charger = (textes) => {
    const avant = version();
    chargerD1(base, textes, SITES).catch(() => {});
    if (version() === avant) throw new Error("faux D1 : chargement incomplet");
  };
  charger(Object.fromEntries(CHEMINS_D1.map((c) => [c, git.fichiers[c]])));
  // Comme après un import : la base connaît les shas des fichiers de Git (ceux de la fausse API).
  base.sqlite.prepare("INSERT OR REPLACE INTO etat (cle, valeur) VALUES (?, ?)").run(ETAT_SHAS, JSON.stringify(Object.fromEntries(CHEMINS_D1.map((c) => [c, sha1(git.fichiers[c])]))));

  const texteD1 = (chemin) => {
    const lignes = (table) => base.sqlite.prepare(`SELECT donnee FROM ${table} ORDER BY rang`).all().map((l) => l.donnee);
    const doc = (c) => base.sqlite.prepare("SELECT texte FROM documents WHERE chemin = ?").get(c)?.texte;
    if (chemin !== CHEMIN_DONNEES) return doc(chemin);
    return assembler({ annonces: lignes("annonces"), masquees: lignes("masquees"), reste: doc("objets:reste") });
  };

  const commits = [];
  let dernier = 0;
  const enregistre = {
    sqlite: base.sqlite,
    prepare: base.prepare,
    async batch(lot) {
      const r = await base.batch(lot);
      const lignes = base.sqlite.prepare("SELECT id, auteur, message, slug FROM journal WHERE id > ? ORDER BY id").all(dernier);
      if (lignes.length) {
        dernier = lignes.at(-1).id;
        commits.push({ message: lignes[0].message, author: JSON.parse(lignes[0].auteur), slugs: lignes.map((l) => l.slug).filter(Boolean) });
      }
      return r;
    },
  };
  const vue = {
    git,
    commits,
    concurrente: null,
    db: {
      prepare: base.prepare,
      async batch(lot) {
        if (vue.concurrente && lot.some((q) => /^INSERT INTO journal/.test(q.sql))) await vue.concurrente();
        return enregistre.batch(lot);
      },
    },
    fichiers: new Proxy({}, {
      get: (_, chemin) => (CHEMINS_D1.includes(chemin) ? texteD1(chemin) : git.fichiers[chemin]),
      has: (_, chemin) => chemin in git.fichiers,
    }),
    donnees: () => JSON.parse(texteD1(CHEMIN_DONNEES)),
    r2: () => texteD1(CHEMIN_R2),
    /** Un fichier changé pour un test, comme par une écriture faite ailleurs : la base est rechargée. */
    poser(chemin, texte) {
      if (!CHEMINS_D1.includes(chemin)) return git.poser(chemin, texte);
      charger(Object.fromEntries(CHEMINS_D1.map((c) => [c, c === chemin ? texte : texteD1(c)])));
    },
    /** Une écriture faite ailleurs (Alix pendant que Grégory enregistre) : `changer(donnees)` modifie la donnée. */
    async ecrireAilleurs(changer, message = "Écriture concurrente") {
      const lu = await lireD1(enregistre, [CHEMIN_DONNEES]);
      const donnees = JSON.parse(lu.textes[CHEMIN_DONNEES]);
      changer(donnees);
      const r = await ecrireD1(enregistre, { etat: lu, fichiers: { [CHEMIN_DONNEES]: versJson(donnees) }, message, auteur: { name: "Ailleurs" }, sites: SITES, quand: Date.now() });
      if (!r.ok) throw new Error("faux D1 : l'écriture concurrente n'est pas passée");
    },
  };
  return vue;
}

/** Une fausse base D1 : le SQLite de Node en mémoire, avec l'API de D1 (prepare, bind, first, all, run, batch). */
export async function fauxD1() {
  return baseD1();
}

// Synchrone, pour que fauxGithub rende sa base déjà chargée.
function baseD1() {
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  const requete = (sql, valeurs = []) => ({
    sql,
    bind: (...v) => {
      if (v.length > 100) throw new Error("D1 : trop de paramètres");
      return requete(sql, v);
    },
    async first() { return sqlite.prepare(sql).get(...valeurs) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...valeurs), success: true }; },
    async run() { const r = sqlite.prepare(sql).run(...valeurs); return { success: true, meta: { changes: Number(r.changes) } }; },
    // Une lecture, ou une écriture avec RETURNING, rend ses lignes, comme D1.
    executer() { return /^\s*(select|pragma)|\breturning\b/i.test(sql) ? { results: sqlite.prepare(sql).all(...valeurs) } : { meta: { changes: Number(sqlite.prepare(sql).run(...valeurs).changes) } }; },
  });
  return {
    sqlite,
    prepare: (sql) => requete(sql),
    // Une transaction : tout passe, ou rien, comme D1.
    async batch(liste) {
      sqlite.exec("BEGIN");
      try { const r = liste.map((q) => q.executer()); sqlite.exec("COMMIT"); return r; } catch (e) { sqlite.exec("ROLLBACK"); throw e; }
    },
  };
}

/** Un faux bucket R2 : put, get (et ses plages), head, delete, en mémoire. */
export function fauxR2() {
  const objets = new Map();
  const envois = new Map();
  return {
    objets,
    async put(cle, octets, options = {}) {
      // Un flux (le corps d'une requête, comme pour une vidéo) se lit comme R2 le ferait ; une chaîne s'écrit en
      // UTF-8, comme R2 (new Uint8Array d'une chaîne rendrait zéro octet).
      const lus = typeof octets === "string" ? new TextEncoder().encode(octets) : octets?.getReader ? await new Response(octets).arrayBuffer()
        : octets instanceof Blob ? await octets.arrayBuffer() : octets;
      const ecrits = new Uint8Array(lus);
      objets.set(cle, { octets: ecrits, type: options.httpMetadata?.contentType });
      // Comme R2 : l'objet écrit (null seulement quand une condition onlyIf échoue).
      return { key: cle, size: ecrits.length };
    },
    async get(cle, options = {}) {
      const o = objets.get(cle);
      if (!o) return null;
      // Une plage « bytes=a-b » (options.range : les en-têtes de la requête), comme R2.
      const plage = /^bytes=(\d+)-(\d*)$/.exec(options.range?.get?.("Range") || "");
      const debut = plage ? Number(plage[1]) : 0;
      const fin = plage && plage[2] ? Math.min(Number(plage[2]), o.octets.length - 1) : o.octets.length - 1;
      const body = plage ? o.octets.slice(debut, fin + 1) : o.octets;
      return {
        body,
        size: o.octets.length,
        ...(plage ? { range: { offset: debut, length: fin - debut + 1 } } : {}),
        httpEtag: '"etag"',
        writeHttpMetadata: (h) => o.type && h.set("Content-Type", o.type),
        // Comme le corps d'un objet de R2 : lu en texte (UTF-8) ou en JSON.
        text: async () => new TextDecoder().decode(body),
        json: async () => JSON.parse(new TextDecoder().decode(body)),
      };
    },
    async head(cle) {
      const o = objets.get(cle);
      return o ? { size: o.octets.length } : null;
    },
    // Comme R2 : les clés d'un préfixe, d'une page (les essais n'en ont jamais plus).
    async list({ prefix = "" } = {}) {
      return { objects: [...objets.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false };
    },
    async delete(cle) {
      objets.delete(cle);
    },
    // L'envoi en parties, presque comme R2 : un identifiant lié à sa clé, des parties numérotées, toutes de la même
    // taille sauf la dernière (sans le minimum de 5 Mio du vrai R2, pour des essais légers ; la gestion coupe à 50 Mio) ; complete() assemble l'objet, abort() oublie l'envoi. `envois` garde ceux qui restent ouverts.
    envois,
    async createMultipartUpload(cle, options = {}) {
      const uploadId = "envoi-" + crypto.randomUUID();
      envois.set(uploadId, { cle, type: options.httpMetadata?.contentType, parties: new Map() });
      return this.resumeMultipartUpload(cle, uploadId);
    },
    resumeMultipartUpload(cle, uploadId) {
      const ouvert = () => {
        const e = envois.get(uploadId);
        if (!e || e.cle !== cle) throw new Error("NoSuchUpload");
        return e;
      };
      return {
        key: cle,
        uploadId,
        async uploadPart(numero, octets) {
          const e = ouvert();
          const lus = new Uint8Array(octets?.getReader ? await new Response(octets).arrayBuffer() : octets);
          const etag = "etag-" + numero + "-" + lus.length;
          e.parties.set(numero, { octets: lus, etag });
          return { partNumber: numero, etag };
        },
        async complete(parties) {
          const e = ouvert();
          const morceaux = parties.map((p) => {
            const x = e.parties.get(p.partNumber);
            if (!x || x.etag !== p.etag) throw new Error("InvalidPart");
            return x.octets;
          });
          if (morceaux.slice(0, -1).some((m) => m.length !== morceaux[0].length)) throw new Error("InvalidPart");
          const tout = new Uint8Array(morceaux.reduce((n, m) => n + m.length, 0));
          morceaux.reduce((o, m) => (tout.set(m, o), o + m.length), 0);
          envois.delete(uploadId);
          objets.set(cle, { octets: tout, type: e.type });
          return { key: cle, size: tout.length };
        },
        async abort() {
          ouvert();
          envois.delete(uploadId);
        },
      };
    },
  };
}

// De vrais débuts de fichiers : le serveur reconnaît le type aux octets.
export const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]);
export const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
export const PDF = new TextEncoder().encode("%PDF-1.7\n%âãÏÓ\n1 0 obj\n");

/**
 * Un faux Gemini pour la traduction (gestion/traduction.mjs) : « EN: » devant chaque texte (« FR: » dans l'autre sens,
 * de l'anglais au français), la même forme. Il répond par le faux fetch de fauxGithub ; `appels` compte les traductions
 * demandées, `sens` garde le sens de chacune, `panne` les fait échouer.
 */
let gemini = null;
export function fauxGemini() {
  gemini = { appels: [], sens: [], panne: false, deforme: false };
  return gemini;
}
function reponseGemini(options) {
  if (!gemini) return new Response("pas de Gemini", { status: 404 });
  const corps = JSON.parse(options.body);
  const versFr = /^Tu traduis de l'anglais au français/.test(corps.systemInstruction.parts[0].text);
  const traduit = (t) => `${versFr ? "FR" : "EN"}: ${t}`;
  const source = JSON.parse(corps.contents[0].parts[0].text);
  gemini.appels.push(source);
  gemini.sens.push(versFr ? "en-fr" : "fr-en");
  if (gemini.panne) return new Response("panne", { status: 500 });
  const sortie = {};
  for (const k of ["titre", "accroche", "adresse"]) if (source[k] != null) sortie[k] = traduit(source[k]);
  if (source.description) {
    sortie.description = source.description.map((b) => (typeof b === "string" ? traduit(b) : b[0] === "titre" ? ["titre", traduit(b[1])] : ["liste", b[1].map(traduit)]));
    if (gemini.deforme) sortie.description.push("un paragraphe de trop");
  }
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(sortie) }] } }] }), { status: 200 });
}
