// Le parcours de Greg dans la gestion, dans un vrai navigateur (Playwright, Chromium) : connexion puis Genève,
// les sites, une fiche, Modifier, les photos, une nouvelle annonce, les réglages, les paramètres d'Alix ; puis le
// téléphone et l'iPad. Le vrai worker sert la page, avec la fausse API GitHub et le faux R2 (tests/gestion-faux.mjs).
//
// À part de `npm test` (il faut Chromium) : npm run test:navigateur
// Chromium manque : npx playwright install chromium

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { BIEN_ESSAI, fauxD1, fauxGithub, fauxR2, fauxGemini, JPEG, siteDeTest } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
const { prixAffiche } = await import(pathToFileURL(path.join(SITE, "gestion", "alix-actions.mjs")));
const { ecrireTrace } = await import(pathToFileURL(path.join(SITE, "gestion", "alix-traces.mjs")));
const { CHEMIN_DONNEES } = await import(pathToFileURL(path.join(SITE, "gestion", "depot.mjs")));
const { indexAvecModules } = await import(pathToFileURL(path.join(SITE, "gestion", "modules.mjs")));
const { composer, lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));

const HOTE = "https://gestion.fourseasonsproperties.ch";
const EMAIL = "essai@navigateur.test";
const MDP = "mot-de-passe-du-parcours";
const gh = fauxGithub(RACINE);
fauxGemini();
const R2 = fauxR2();
const D1 = await fauxD1();
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };
// Alix compose le PDF d'une annonce sur le socle MEGGA ; ici, la porte simulée rend un PDF de sa forme et garde ce
// que la gestion lui a demandé. La composition elle-même est testée dans megga-agents.
const pdfsComposes = [];
let socleEnPanne = false;
// Le journal d'Alix (gestion/alix.mjs) : la porte rend d'abord les statuts de `refus` (503 : Alix endormie, 401 : la clé
// refusée), puis le journal, après `attente` ms.
const journalAlix = { attente: 0, refus: [], appels: 0 };
const conversationAlix = { attente: 600, panne: false, recus: [], reponse: "Vous avez 3 biens à Cologny, dont 2 villas et 1 appartement." };
// Les gestes d'Alix (lot 2) : allumés, la porte simulée fait comme le noyau. « Baisse le prix … à N » prépare et demande
// un oui ; « oui » écrit, pendant la requête, dans la gestion en Alix (clé, X-Gestion-Compte, x-alix-tour égal au tour
// reçu), puis rend la réponse avec la carte du bien. Le fil qu'elle rend en GET garde ces messages, ids compris.
const gestesAlix = { actif: false, bien: "", montant: 0, fil: [], n: 0, cle: "x".repeat(40) };
// « À traiter » (lot 3) : allumé, la porte rend un journal sans visiteur et aucun rappel, et range chaque trace
// (POST …/conversation/trace, compte signé) dans le fil qu'elle rend en GET. `journal` et `rappels` : ce que le parcours
// « À traiter » y met ; les rappels partent à 9 h (heure "09:00" du client).
const traceAlix = { actif: false, fil: [], n: 0, journal: [], rappels: [] };
// Les pièces et la fiche (lot 4) : un PDF joint se lit ; « Fais une fiche… » rend 202, puis ses étapes (photos, texte,
// page) une relecture après l'autre, puis « La voici. » et la fiche ; `sansFin` garde le tour en cours (Arrêter). La
// porte reçoit les pièces ({cle, nom, type}) ; l'envoi préparé (`envoi`) est la ligne « Envoyer à … ? ».
// Correctifs du 19.12.2026 : `etatEnvoi` (« echec » garde l'envoi préparé), `pannesTour` (les N relectures suivantes du tour
// rendent 503), `attentePost` (le POST d'une fiche attend avant son 202), `dejaFini` (Arrêter trouve le tour déjà fini :
// {arrete: false}).
const piecesAlix = { actif: false, fil: [], n: 0, recus: [], tours: new Map(), arretes: [], sansFin: false, envoi: null, gestesEnvoi: [], corpsEnvoi: [],
  etatEnvoi: null, pannesTour: 0, attentePost: 0, dejaFini: false };
// Ce qu'Alix dit (lot 5) : allumé, la porte simulée rend `liste` (des slugs, comme le socle) pour « Mes maisons à
// Marbella », « Lequel ? » et la liste `lequel` pour « Envoie la fiche de la maison », puis, le bien reçu (`bien`), la
// réponse avec sa carte ; « Baisse le prix… » et « oui » passent aux gestes du lot 2. Le fil qu'elle rend en GET garde
// ces messages ; le parcours y pose aussi ce qu'Alix « envoie d'elle-même » entre deux relectures.
const listeAlix = { actif: false, fil: [], n: 0, recus: [], liste: [], lequel: [] };
// La recherche dans le fil (lot 6) : allumé, le fil rendu en GET porte ces messages après les deux du début.
const rechercheAlix = { actif: false, fil: [] };
async function alixEcrit(methode, chemin, tour, corps) {
  const r = await courant.worker.fetch(new Request(HOTE + "/api/gestion" + chemin, {
    method: methode, body: corps ? JSON.stringify(corps) : undefined,
    headers: { authorization: "Bearer " + gestesAlix.cle, "x-gestion-compte": EMAIL, "content-type": "application/json", ...(tour ? { "x-alix-tour": tour } : {}) },
  }), courant.env);
  return { status: r.status, json: await r.json().catch(() => null) };
}
async function reponseDesGestes(recu) {
  const quand = Math.floor(Date.now() / 1000);
  const n = ++gestesAlix.n;
  let rendu;
  const baisse = /^Baisse le prix .* à ([\d\s’']+)$/.exec(recu.texte);
  if (baisse) {
    gestesAlix.montant = Number(baisse[1].replace(/\D/g, ""));
    rendu = { reponse: `Je passe le prix à CHF ${gestesAlix.montant} ? Répondez oui pour confirmer.`, id: "g" + n, quand };
  } else if (recu.texte === "oui" && gestesAlix.montant) {
    const sha = (await alixEcrit("GET", "/resume", recu.tour)).json?.sha;
    const fait = await alixEcrit("PUT", "/annonces/" + gestesAlix.bien, recu.tour, { sha, champs: { prix: { montant: gestesAlix.montant, devise: "CHF" } } });
    if (fait.status !== 200) throw new Error("la baisse d'Alix n'est pas passée : " + JSON.stringify(fait.json));
    gestesAlix.montant = 0;
    rendu = { reponse: "C'est fait.", id: "g" + n, quand, cartes: [{ genre: "bien", ref: gestesAlix.bien }] };
  } else rendu = { reponse: "Bien.", id: "g" + n, quand };
  gestesAlix.fil.push({ id: "q" + n, de: "greg", texte: recu.texte, quand: quand - 1 }, { id: rendu.id, de: "alix", texte: rendu.reponse, quand });
  return Response.json(rendu);
}
{
  const vrai = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://porte.socle.test/")) return vrai(url, init);
    const cheminPorte = new URL(String(url)).pathname;
    if ((traceAlix.actif || piecesAlix.actif) && cheminPorte.endsWith("/rappels")) return Response.json({ rappels: traceAlix.rappels, heure: "09:00" });
    // Les visiteurs mis en relation sur WhatsApp (lot 5) : aucun ici.
    if (cheminPorte.endsWith("/appels")) return Response.json({ appels: [] });
    if (cheminPorte.endsWith("/conversation/trace")) {
      if (!/^v3:[a-z0-9][a-z0-9._-]{0,79}:[0-9]+:[0-9a-f]{64}$/.test(init?.headers?.["x-gestion-compte"] ?? "")) return Response.json({ erreur: "compte refusé" }, { status: 403 });
      const quand = Math.floor(Date.now() / 1000), id = "t" + ++traceAlix.n;
      traceAlix.fil.push({ id, de: "alix", texte: JSON.parse(init.body).texte, quand });
      return Response.json({ id, quand });
    }
    if ((piecesAlix.actif || traceAlix.actif) && cheminPorte.endsWith("/envoi")) {
      if ((init?.method || "GET") === "GET") return Response.json({ envoi: piecesAlix.envoi });
      // Comme le socle (megga-agents#639) : {geste, quand}, rien d'autre ; `quand` comparé à la milliseconde.
      const corps = JSON.parse(init.body), { geste } = corps;
      piecesAlix.corpsEnvoi.push(corps);
      if (Object.keys(corps).sort().join() !== "geste,quand" || typeof corps.quand !== "number") return Response.json({ erreur: "corps refusé" }, { status: 400 });
      if (!piecesAlix.envoi || Math.round(corps.quand * 1000) !== Math.round(piecesAlix.envoi.quand * 1000)) return Response.json({ etat: "aucun", nom: null, numero: null, slug: null });
      piecesAlix.gestesEnvoi.push(geste);
      // Comme le socle (site_envoi_geste) : sans nom, le nom est le numéro, sans « + ».
      const numero = String(piecesAlix.envoi?.numero || "").replace(/\D/g, "");
      const nom = piecesAlix.envoi?.nom || numero;
      const etat = piecesAlix.etatEnvoi || (geste === "envoyer" ? "envoye" : "annule");
      if (etat !== "echec") piecesAlix.envoi = null;
      return Response.json({ etat, nom, numero, slug: null });
    }
    if (piecesAlix.actif && cheminPorte.endsWith("/conversation/tour")) {
      const t = piecesAlix.tours.get(new URL(String(url)).searchParams.get("tour"));
      if (!t || t.arrete) return Response.json({ erreur: "inconnu" }, { status: 404 });
      if (piecesAlix.pannesTour > 0) { piecesAlix.pannesTour--; return Response.json({ erreur: "endormie" }, { status: 503 }); }
      t.lu++;
      const etapes = [{ code: "photos", n: 1 }, { code: "texte", n: 0 }, { code: "page", n: 0 }];
      if (t.sansFin || t.lu <= 3) return Response.json({ en_cours: true, etapes: etapes.slice(0, Math.min(t.lu, 3)) });
      const quand = Math.floor(Date.now() / 1000);
      if (!t.fini) { t.fini = true; piecesAlix.fil.push({ id: t.id, de: "alix", texte: "La voici.", quand }); }
      return Response.json({ reponse: "La voici.", id: t.id, quand, pieces: [{ n: 1, genre: "document", nom: "fiche-essai.pdf", type: "application/pdf", legende: "Villa d’essai" }] });
    }
    if (piecesAlix.actif && cheminPorte.endsWith("/conversation/piece")) return new Response("%PDF-1.7\n%âãÏÓ\n1 0 obj\n" + "%".repeat(2000), { headers: { "content-type": "application/pdf" } });
    if (piecesAlix.actif && cheminPorte.endsWith("/conversation/arreter")) {
      const { tour } = JSON.parse(init.body), t = piecesAlix.tours.get(tour);
      piecesAlix.arretes.push(tour);
      // Déjà fini au socle : rien à arrêter, la prochaine relecture rend la réponse.
      if (t && piecesAlix.dejaFini) { t.sansFin = false; t.lu = 99; return Response.json({ arrete: false }); }
      if (t) t.arrete = true;
      return Response.json({ arrete: !!t });
    }
    if (traceAlix.actif && String(url).includes("/journal?")) return Response.json({ periode: "", total: traceAlix.journal.length, personnes: traceAlix.journal });
    // Le lot 5 : aucun visiteur à ajouter (la ligne passerait le bouton en sable).
    if (listeAlix.actif && String(url).includes("/journal?")) return Response.json({ periode: "", total: 0, personnes: [] });
    if (String(url).includes("/journal?")) {
      journalAlix.appels++;
      const statut = journalAlix.refus.shift();
      if (statut) return Response.json({ erreur: "refus" }, { status: statut });
      await new Promise((ok) => setTimeout(ok, journalAlix.attente));
      return Response.json({ periode: "", total: 1, personnes: [{ personne: "+41790000031", nom: "Marion", role: "visiteur", dernier: 1794860000, messages: 2, extraits: [{ sens: "recu", texte: "Bonjour, la villa est-elle libre ?", quand: 1794860000 }] }] });
    }
    // Le panneau d'Alix (gestion/alix.mjs, module alix-panneau) : un historique de deux messages, puis une réponse ;
    // `panne` rend 503 (Alix ne répond pas). Le compte se lit dans l'en-tête signé X-Gestion-Compte (v3:<compte>:…),
    // jamais dans l'adresse ni dans le corps ; sans lui, 403 comme le noyau.
    if (new URL(String(url)).pathname.endsWith("/conversation")) {
      const compte = /^v3:([a-z0-9][a-z0-9._-]{0,79}):[0-9]+:[0-9a-f]{64}$/.exec(init?.headers?.["x-gestion-compte"] ?? "")?.[1];
      if (!compte) return Response.json({ erreur: "compte refusé" }, { status: 403 });
      if ((init?.method || "GET") === "GET") {
        const hier = Math.floor(Date.now() / 1000) - 86400;
        const fil = [...(gestesAlix.actif ? gestesAlix.fil : []), ...traceAlix.fil, ...(piecesAlix.actif ? piecesAlix.fil : []), ...(listeAlix.actif ? listeAlix.fil : []), ...(rechercheAlix.actif ? rechercheAlix.fil : [])];
        // Comme le socle : le fil dans l'ordre du temps (le lot 5 mêle ses messages, les gestes et les traces).
        if (listeAlix.actif) fil.sort((a, b) => a.quand - b.quand);
        return Response.json({ messages: [{ id: 1, de: "greg", texte: "Bonjour Alix", quand: hier }, { id: 2, de: "alix", texte: "Bonjour, je suis là.", quand: hier + 60 }, ...fil], suite: null });
      }
      conversationAlix.recus.push({ ...JSON.parse(init.body), compte });
      if (listeAlix.actif) {
        const recu = JSON.parse(init.body);
        listeAlix.recus.push(recu);
        if (/^Baisse le prix /.test(recu.texte) || recu.texte === "oui") return reponseDesGestes(recu);
        const n = ++listeAlix.n, quand = Math.floor(Date.now() / 1000);
        let rendu = { reponse: "Bien." };
        if (recu.texte === "Mes maisons à Marbella") rendu = { reponse: "En voici six.", liste: listeAlix.liste };
        else if (recu.texte === "Mes biens mêlés") rendu = { reponse: "Six biens mêlés.", liste: listeAlix.melee };
        else if (recu.texte === "Envoie la fiche de la maison" && !recu.bien) rendu = { reponse: "Lequel ?", liste: listeAlix.lequel };
        else if (recu.bien) rendu = { reponse: "Je prépare sa fiche.", cartes: [{ genre: "bien", ref: recu.bien }] };
        listeAlix.fil.push({ id: "lq" + n, de: "greg", texte: recu.texte, quand: quand - 1 }, { id: "lr" + n, de: "alix", texte: rendu.reponse, quand });
        return Response.json({ ...rendu, id: "lr" + n, quand });
      }
      if (piecesAlix.actif) {
        const recu = JSON.parse(init.body), n = ++piecesAlix.n, quand = Math.floor(Date.now() / 1000);
        piecesAlix.recus.push(recu);
        piecesAlix.fil.push({ id: "pq" + n, de: "greg", texte: recu.texte, quand: quand - 1 });
        if (/^Fais une fiche/.test(recu.texte)) {
          piecesAlix.tours.set(recu.tour, { id: "pf" + n, lu: 0, sansFin: piecesAlix.sansFin, arrete: false, fini: false });
          if (piecesAlix.attentePost) await new Promise((ok) => setTimeout(ok, piecesAlix.attentePost));
          return Response.json({ en_cours: true }, { status: 202 });
        }
        const nom = recu.pieces?.[0]?.nom;
        const reponse = nom ? `J’ai lu « ${nom} ». Il parle d’un mandat d’essai.` : "Bien.";
        piecesAlix.fil.push({ id: "pr" + n, de: "alix", texte: reponse, quand });
        return Response.json({ reponse, id: "pr" + n, quand });
      }
      if (gestesAlix.actif) return reponseDesGestes(JSON.parse(init.body));
      await new Promise((ok) => setTimeout(ok, conversationAlix.attente));
      if (conversationAlix.panne) return Response.json({ erreur: "endormie" }, { status: 503 });
      return Response.json({ reponse: conversationAlix.reponse, id: conversationAlix.id ?? 3, quand: Math.floor(Date.now() / 1000) });
    }
    pdfsComposes.push(Object.fromEntries(new URL(String(url)).searchParams));
    if (socleEnPanne) return new Response("boum", { status: 502 });
    return new Response("%PDF-1.7\n" + "%".repeat(30000), { headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="fiche.pdf"' } });
  };
}
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: "gregory-lyonnet", email: EMAIL, role: "admin", hash: await fabriquerHash(MDP) }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30), PHOTOS: R2, RECHERCHES: D1,
  ACCES_SECRET: "a".repeat(40), COMPTEURS: D1,
  SOCLE_URL: "https://porte.socle.test", SOCLE_SITE_CLE: "c".repeat(40), GESTION_PANNEAU_CLE: "p".repeat(40),
  ASSETS: {
    fetch(requete) {
      let p = decodeURIComponent(new URL(requete.url).pathname);
      if (p.endsWith("/")) p += "index.html";
      const f = path.join(SITE, p);
      if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response("absent", { status: 404 });
      // index.html tel que le déploiement l'écrit pour Four Seasons (scripts/site-config.mjs) : sans les modules qu'elle n'a pas.
      const corps = p === "/gestion/index.html" ? indexAvecModules(fs.readFileSync(f, "utf8"), lireClient("fourseasons").modules) : fs.readFileSync(f);
      return new Response(corps, { headers: { "content-type": TYPES[path.extname(f)] || "application/octet-stream" } });
    },
  },
};

// Le worker servi : le vrai, puis la copie d'un client à moins de modules (en fin de parcours).
let courant = { worker, env };
// Le serveur local : le navigateur parle à localhost, le worker croit servir gestion.fourseasonsproperties.ch.
const serveur = http.createServer(async (req, res) => {
  const morceaux = [];
  for await (const m of req) morceaux.push(m);
  const entetes = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (k !== "host") entetes.set(k, Array.isArray(v) ? v.join(", ") : v);
  if (entetes.has("origin")) entetes.set("origin", HOTE);
  const r = await courant.worker.fetch(new Request(HOTE + req.url, { method: req.method, headers: entetes,
    body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(morceaux), duplex: "half" }), courant.env);
  const sortie = {};
  r.headers.forEach((v, k) => { sortie[k] = k === "set-cookie" ? v.replace(/;\s*Secure/i, "") : k === "location" ? v.replace(HOTE, "") : v; });
  delete sortie["content-encoding"];
  res.writeHead(r.status, sortie);
  res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((ok) => serveur.listen(0, "127.0.0.1", ok));
const ADRESSE = `http://localhost:${serveur.address().port}`;

let reussis = 0;
const echecs = [];
// Les captures d'écran des essais, dans le dossier CAPTURES quand il est donné.
const capture = async (nom) => { if (process.env.CAPTURES) await page.screenshot({ path: path.join(process.env.CAPTURES, nom + ".png") }); };
function cas(nom, ok, detail) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}${!ok && detail ? " : " + detail : ""}`);
}
// Un temps mesuré (ms). Sur le Mac, un dépassement est un échec. Sur GitHub Actions, le processeur partagé varie
// d'un passage à l'autre (366 puis 1233 ms pour le même geste, 09.12.2026) : le dépassement est signalé, sans échec.
function mesure(nom, ok) {
  if (ok || !process.env.CI) return cas(nom, ok);
  reussis++;
  console.log(`  lent  ${nom} (machine partagée, non compté)`);
}
const donnees = () => gh.donnees();
const lireR2 = (cle) => R2.objets.has(cle);

// L'annonce des Nouveautés s'ouvre une fois par appareil pour un admin (module apparence, allumé en V2.15.0) : ces
// parcours testent autre chose, on la marque vue d'avance. gestion-apparence-navigateur teste l'annonce elle-même.
const nvVueDAvance = () => { try { localStorage.setItem("fsp-nouveautes-vues", "1"); } catch (e) {} };
let navigateur;
try {
  navigateur = await chromium.launch();
  const ouvrirPage = navigateur.newPage.bind(navigateur), ouvrirContexte = navigateur.newContext.bind(navigateur);
  navigateur.newPage = async (o) => { const p = await ouvrirPage(o); await p.addInitScript(nvVueDAvance); return p; };
  navigateur.newContext = async (o) => { const c = await ouvrirContexte(o); await c.addInitScript(nvVueDAvance); return c; };
} catch (e) {
  console.error("Chromium introuvable : npx playwright install chromium\n" + String(e.message).split("\n")[0]);
  serveur.close();
  process.exit(1);
}
const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
const toast = async (texte) => { await page.locator("#toast", { hasText: texte }).waitFor({ timeout: 8000 }); return true; };
// Rechargée, la page revient où elle était (V2.20.0) : les biens ne sont attendus que dans le portefeuille.
// S.carnets : les clients, les partenaires et les accès sont lus aussi, après les annonces (24.12.2026).
const pret = () => page.waitForFunction(() => typeof S !== "undefined" && S.pret && S.carnets && (S.vue !== "portefeuille" || document.querySelectorAll(".carte, .liste-ligne, .vide").length > 0));
// Le serveur a fini avant que l'écran le montre : ce qu'on attend à l'écran s'attend, il ne se lit pas aussitôt.
const parti = (sel) => page.locator(sel).waitFor({ state: "detached", timeout: 5000 }).then(() => true, () => false);
// Les gestes envoyés au serveur sont tous partis (le rangement des photos n'attend plus le serveur pour s'afficher).
const calme = () => page.waitForFunction(() => !document.body.classList.contains("occupe"));
// Les entrées du menu de gauche et de la barre du bas, dans l'ordre, telles que l'application les dessine.
const entreesDuMenu = () => [...document.querySelectorAll("#nav > *")].map((e) => (e.classList.contains("nav-tete") ? "tête " + e.textContent : `${e.dataset.a} ${e.dataset.v}`));
const entreesDuBas = () => [...document.querySelectorAll("#bas > button")].map((e) => `${e.dataset.a} ${e.dataset.v}`);
// Celles d'avant les modules, pour un administrateur (app/vues.js, rendreNav, au 17.12.2026).
const MENU_COMPLET = ["tête Biens", "aller-site tous", "aller-site geneve", "aller-site dubai", "aller-site marbella", "aller-statut masquee", "aller-statut archivee",
  "aller recherches", "aller recherches", "aller partenaires", "aller match", "aller notes", "aller fiches", "tête Alix", "aller alix", "aller parametres", "tête Sites", "aller acces"];
const BAS_COMPLET = ["aller portefeuille", "aller recherches", "aller alix", "plus "];

try {
  console.log("Connexion et arrivée");
  await page.goto(ADRESSE + "/gestion/connexion");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="pass"]', MDP);
  await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').click()]);
  await pret();
  cas("à la connexion, Greg arrive sur Genève", (await page.textContent("h1.titre-page")).trim() === "Genève");
  // Les modules (tâche 11 bis) : Four Seasons les allume tous, le menu et la barre du bas gardent leurs entrées.
  cas("avec tous les modules, le menu a les mêmes entrées qu'avant", JSON.stringify(await page.evaluate(entreesDuMenu)) === JSON.stringify(MENU_COMPLET));
  cas("…et la barre du bas aussi", JSON.stringify(await page.evaluate(entreesDuBas)) === JSON.stringify(BAS_COMPLET));
  cas("seulement les biens de Genève", await page.evaluate(() => filtrer().every((b) => b.site === "geneve")));
  // V2.3.1 (Greg, 22.11.2026) : la liste par défaut, les derniers biens enregistrés en premier.
  // La même règle que la gestion : la date d'ajout d'abord (les biens créés depuis la V2.3.1 en ont une), puis l'ordre.
  const derniere = donnees().annonces.map((a, i) => ({ ...a, i })).filter((a) => a.localite_slug !== "marbella" && a.localite_slug !== "dubai")
    .sort((a, b) => (b.ajoutee || "").localeCompare(a.ajoutee || "") || b.i - a.i)[0].slug;
  cas("la liste, pas la grille, à l'ouverture", await page.locator("#vue .liste-ligne").count() > 0 && await page.locator("#vue .carte").count() === 0);
  cas("« Les plus récents » : le dernier bien enregistré en tête", (await page.getAttribute("#vue .liste-ligne", "data-v")) === derniere);
  await page.evaluate(() => { S.prix = "decroissant"; rendre(); });
  const enTetePrix = await page.getAttribute("#vue .liste-ligne", "data-v");
  await page.evaluate(() => { S.prix = ""; rendre(); });
  cas("…et le tri change bien l'ordre", enTetePrix !== derniere && (await page.getAttribute("#vue .liste-ligne", "data-v")) === derniere);
  // Prix croissant (Greg, 06.12.2026) : l'ordre inverse du décroissant, les prix sur demande toujours en fin de liste.
  const ordrePrix = (sens) => page.evaluate((t) => { S.prix = t; rendre(); const c = (b) => b.montant == null ? null : b.montant * TAUX[b.devise]; return filtrer().map(c); }, sens);
  const monte = await ordrePrix("croissant"), descend = await ordrePrix("decroissant");
  const chiffres = (l) => l.filter((x) => x != null), finSurDemande = (l) => l.slice(l.findIndex((x) => x == null)).every((x) => x == null) || !l.includes(null);
  cas("« Prix croissant » : du moins cher au plus cher, les prix sur demande à la fin",
    chiffres(monte).every((x, i, t) => i === 0 || t[i - 1] <= x) && finSurDemande(monte)
    && chiffres(descend).every((x, i, t) => i === 0 || t[i - 1] >= x) && finSurDemande(descend) && monte.length === descend.length);
  await page.evaluate(() => { S.prix = ""; rendre(); });
  // Le tri par prix dans son propre menu, juste après « Les plus récents » (Greg, vocal du 10.12.2026).
  const menus = await page.evaluate(() => [...document.querySelectorAll(".filtres select")].map((s) => [s.dataset.c, [...s.options].map((o) => o.textContent)]));
  const iTri = menus.findIndex(([c]) => c === "tri");
  cas("ordinateur : « Les plus récents », puis un menu pour le prix et un pour la surface",
    iTri >= 0 && menus[iTri][1].join("|") === "Les plus récents"
    && menus[iTri + 1]?.[0] === "prix" && menus[iTri + 1][1].join("|") === "Trier par prix|Prix croissant|Prix décroissant"
    && menus[iTri + 2]?.[0] === "surface" && menus[iTri + 2][1].join("|") === "Trier par surface|Surface décroissante");
  await page.click("#f-prix + .deroulant");
  await page.click('.menu-deroulant .sugg[data-valeur="croissant"]');
  await page.waitForTimeout(100);
  const ordreAffiche = await page.evaluate(() => [...document.querySelectorAll("#vue .liste-ligne")].map((e) => { const b = bienDe(e.dataset.v); return b.montant == null ? null : b.montant * TAUX[b.devise]; }));
  const prixAffiches = ordreAffiche.filter((x) => x != null);
  cas("…choisir « Prix croissant » au clic trie toute la liste affichée par prix", prixAffiches.length > 2 && prixAffiches.every((x, i, t) => i === 0 || t[i - 1] <= x)
    && (await page.textContent("#f-prix + .deroulant")).trim() === "Prix croissant");
  // Les lignes de la barre se reconnaissent à leur hauteur (un élément commence une ligne s'il est sous le bas de la
  // précédente), pas à leur top arrondi : le bouton et les menus d'une même ligne n'ont pas le même top. À 1280 px, la barre
  // passe à la ligne avec ou sans prix choisi.
  await page.setViewportSize({ width: 1280, height: 900 });
  const lignesBarre = await page.evaluate(() => {
    const r = [...document.querySelectorAll(".filtres > .deroulant, .filtres > .btn")].map((e) => e.getBoundingClientRect()).sort((x, y) => x.top - y.top), lignes = [];
    for (const x of r) { const l = lignes.at(-1); if (l && x.top < l.bas) { l.haut = Math.min(l.haut, x.top); l.bas = Math.max(l.bas, x.bottom); } else lignes.push({ haut: x.top, bas: x.bottom }); }
    return lignes;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  cas("…à 1280 px, la barre passe à la ligne avec 16 px au moins entre les deux lignes", lignesBarre.length >= 2 && lignesBarre.every((l, i) => i === 0 || l.haut - lignesBarre[i - 1].bas >= 16));
  await page.click("#f-surface + .deroulant");
  await page.click('.menu-deroulant .sugg[data-valeur="decroissante"]');
  await page.waitForTimeout(100);
  // Chaque menu garde son choix (Julien, 10.12.2026) : la liste suit le prix, la surface départage les prix égaux.
  const pile = await page.evaluate(() => [...document.querySelectorAll("#vue .liste-ligne")].map((e) => { const b = bienDe(e.dataset.v); return [b.montant == null ? null : b.montant * TAUX[b.devise], b.surface || 0]; }));
  cas("…« Surface décroissante » garde le prix choisi : la liste suit le prix, puis la surface",
    await page.evaluate(() => S.prix === "croissant" && S.surface === "decroissante") && (await page.textContent("#f-prix + .deroulant")).trim() === "Prix croissant"
    && pile.every(([x, s], i) => i === 0 || (() => { const [px, ps] = pile[i - 1]; if (px == null) return x == null; if (x == null) return true; return px < x || (px === x && ps >= s); })()));
  await page.evaluate(() => { S.prix = ""; rendre(); });
  const surfaces = await page.evaluate(() => [...document.querySelectorAll("#vue .liste-ligne")].map((e) => bienDe(e.dataset.v).surface || 0));
  cas("…sans prix, « Surface décroissante » range la liste par surface", surfaces.length > 2 && surfaces.every((x, i, t) => i === 0 || t[i - 1] >= x));
  await page.evaluate(() => { S.prix = "croissant"; rendre(); });
  await page.click("#f-tri + .deroulant");
  await page.click('.menu-deroulant .sugg[data-valeur="recent"]');
  await page.waitForTimeout(100);
  cas("…et revenir à « Les plus récents » efface le prix et la surface", await page.evaluate(() => S.prix === "" && S.surface === "" && S.tri === "recent")
    && (await page.textContent("#f-surface + .deroulant")).trim() === "Trier par surface"
    && (await page.textContent("#f-prix + .deroulant")).trim() === "Trier par prix" && (await page.getAttribute("#vue .liste-ligne", "data-v")) === derniere);

  // Un message arrivé pendant que le précédent s'effaçait disparaissait avec lui (vu sur la CI le 24.12.2026).
  const message = await page.evaluate(async () => {
    const e = document.querySelector("#toast"), image = () => new Promise((r) => requestAnimationFrame(r)), dors = (ms) => new Promise((r) => setTimeout(r, ms));
    toast("Premier message"); await dors(3000);
    const fin = performance.now() + 3000;
    while (!e.hidden && +getComputedStyle(e).opacity === 1 && performance.now() < fin) await image();
    const pris = !e.hidden && +getComputedStyle(e).opacity < 1;
    toast("Second message"); await dors(900);
    const vu = [pris, e.textContent, e.hidden, +getComputedStyle(e).opacity, getComputedStyle(e).transform];
    e.hidden = true;
    return vu;
  });
  cas("un message qui arrive pendant que le précédent s'efface reste à l'écran", JSON.stringify(message.slice(0, 4)) === JSON.stringify([true, "Second message", false, 1]), JSON.stringify(message));
  console.log("La version");
  cas("le numéro de version est sous Réglages et Déconnexion", (await page.textContent("#version")).trim() === await page.evaluate(() => VERSIONS[0].numero) && /^V\d+\.\d+\.\d+$/.test((await page.textContent("#version")).trim()));
  await page.click("#version");
  cas("il ouvre la page des versions, sans la recherche des biens", (await page.textContent("h1.titre-page")).trim() === "Versions" && await page.isHidden(".barre"));
  // Un journal par jour (Julien, 24.12.2026) : tout y est, mot pour mot, le dernier jour ouvert.
  const versions = await page.evaluate(() => {
    const net = (t) => t.replace(/\s+/g, " ").trim(), jours = new Set(VERSIONS.map((v) => v.date));
    const ecrits = VERSIONS.flatMap((v) => v.changements.map((c) => net(Array.isArray(c) ? c[1] : c))).sort();
    const lus = [...document.querySelectorAll(".vs-version li")].map((e) => net(e.textContent)).sort();
    return { memes: ecrits.length > 200 && JSON.stringify(ecrits) === JSON.stringify(lus), jours: jours.size, blocs: document.querySelectorAll(".vs-jour").length,
      ouverts: [...document.querySelectorAll(".vs-jour.ouvert [data-a='versions-jour']")].map((b) => b.dataset.v), date: VERSIONS[0].date,
      numeros: [...document.querySelectorAll(".vs-apercu .vs-num")].every((e) => /^V\d+\.\d+\.\d+$/.test(e.textContent)) };
  });
  cas("chaque changement y est mot pour mot, une date par jour", versions.memes && versions.blocs === versions.jours, JSON.stringify(versions));
  cas("seul le dernier jour est ouvert, et un jour fermé porte un seul numéro", versions.ouverts.length === 1 && versions.ouverts[0] === versions.date && versions.numeros);
  const jourFerme = page.locator(".vs-jour:not(.ouvert) [data-a='versions-jour']").first(), dateFermee = await jourFerme.getAttribute("data-v");
  const ceJour = page.locator(`[data-a="versions-jour"][data-v="${dateFermee}"]`);
  await jourFerme.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  cas("Entrée ouvre un jour", (await ceJour.getAttribute("aria-expanded")) === "true" && await page.locator(".vs-jour.ouvert .vs-version").last().isVisible());
  await ceJour.click();
  await page.waitForTimeout(400);
  cas("un clic le replie, et son texte n'est plus atteignable", (await ceJour.getAttribute("aria-expanded")) === "false"
    && await page.evaluate((d) => getComputedStyle(document.querySelector(`[data-a="versions-jour"][data-v="${d}"]`).closest(".vs-jour").querySelector(".vs-pli")).visibility === "hidden", dateFermee));
  await page.click('[data-a="versions-genre"][data-v="Fix"]');
  cas("« Fix » ne garde que les fixes, le premier jour ouvert", await page.evaluate(() => {
    const n = VERSIONS.flatMap((v) => v.changements).filter((c) => Array.isArray(c) && c[0] === "Fix").length;
    return document.querySelectorAll(".vs-version li").length === n && [...document.querySelectorAll(".vs-genre")].every((e) => e.textContent === "Fix")
      && document.querySelector(".vs-jour").classList.contains("ouvert") && document.querySelector('[data-v="Fix"]').getAttribute("aria-pressed") === "true";
  }));
  await page.click('[data-a="versions-genre"][data-v=""]');
  cas("« Tout » ramène tout", (await page.locator(".vs-jour").count()) === versions.jours);
  await page.click('#nav [data-a="aller-site"][data-v="geneve"]');

  console.log("Les sites");
  await page.click('#nav [data-a="aller-site"][data-v="dubai"]');
  cas("Dubaï", (await page.textContent("h1.titre-page")).trim() === "Dubaï");
  await page.click('#nav [data-a="aller-site"][data-v="marbella"]');
  cas("Marbella", (await page.textContent("h1.titre-page")).trim() === "Marbella");
  await page.click('#nav [data-a="aller-site"][data-v="geneve"]');

  console.log("Fluidité");
  // Chaque geste : le temps de calcul, puis l'image la plus longue pendant son animation (60 images par seconde = 17 ms).
  const mesurerTout = () => page.evaluate(async () => {
    const att = (ms) => new Promise((r) => setTimeout(r, ms));
    async function mesurer(nom, geste) {
      const ecarts = [];
      let prec = 0, fin = false;
      const boucle = (t) => { if (prec) ecarts.push(t - prec); prec = t; if (!fin) requestAnimationFrame(boucle); };
      requestAnimationFrame(boucle);
      await att(50);
      const t0 = performance.now();
      geste();
      const calcul = performance.now() - t0;
      await att(600);
      fin = true;
      return { nom, calcul: Math.round(calcul), image: Math.round(Math.max(...ecarts)) };
    }
    const slug = BIENS.find((b) => b.site === "geneve" && b.photos.length > 2).slug;
    return [
      await mesurer("Genève vers Marbella", () => A["aller-site"]("marbella")),
      await mesurer("vers tout le portefeuille", () => A["aller-site"]("tous")),
      await mesurer("onglet Villas", () => A.groupe("Villas")),
      await mesurer("liste", () => A.affichage("liste")),
      await mesurer("grille", () => A.affichage("grille")),
      await mesurer("vers Genève", () => A["aller-site"]("geneve")),
      await mesurer("ouvrir une fiche", () => A.ouvrir(slug)),
      await mesurer("photo suivante", () => A["photo-pas"]("1")),
      await mesurer("Modifier", () => A.modifier()),
      await mesurer("fermer", () => A.fermer()),
      await mesurer("Photos", () => A.photos()),
      await mesurer("fermer", () => A.fermer()),
      await mesurer("retour", () => A.retour()),
      await mesurer("Recherches", () => A.aller("recherches")),
      await mesurer("Partenaires", () => A.aller("partenaires")),
      await mesurer("Paramètres", () => A.aller("parametres")),
      await mesurer("Nouvelle annonce", () => A.creer()),
      await mesurer("fermer", () => A.fermer()),
      await mesurer("vers Genève", () => A["aller-site"]("geneve")),
    ];
  });
  const montrer = (liste) => liste.forEach((m) => console.log(`       ${m.nom} : calcul ${m.calcul} ms, image la plus longue ${m.image} ms`));
  const mesures = await mesurerTout();
  montrer(mesures);
  mesure("aucun geste ne calcule plus de 50 ms", mesures.every((m) => m.calcul <= 50));
  mesure("aucune image de plus de 50 ms pendant les animations (pas d'à-coup visible)", mesures.every((m) => m.image <= 50));
  // Un téléphone moyen : le processeur ralenti quatre fois (Chrome DevTools).
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  console.log("     processeur quatre fois plus lent :");
  const lentes = await mesurerTout();
  montrer(lentes);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  mesure("téléphone moyen : aucun geste ne calcule plus de 100 ms", lentes.every((m) => m.calcul <= 100));
  mesure("téléphone moyen : aucune image de plus de 100 ms", lentes.every((m) => m.image <= 100));

  console.log("Une fiche et Modifier");
  const slug = await page.evaluate(() => BIENS.find((b) => b.site === "geneve" && b.statut === "enligne" && b.photos.length > 2).slug);
  await page.click(`#vue [data-a="ouvrir"][data-v="${slug}"]`);
  await page.waitForSelector(".f-titre");
  cas("la fiche s'ouvre", (await page.textContent(".f-titre")).length > 5);
  // Effacer (Greg, 26.11.2026) : à côté de la visibilité, avec confirmation ; le lien du site descend sur la ligne de la
  // référence, pour que le haut de la fiche tienne sur une ligne dès 1280 px.
  await page.click('.f-haut [data-a="effacer"]');
  cas("« Effacer » à côté de la visibilité demande confirmation", (await page.textContent("#f-titre")) === "Effacer ce bien ?");
  await page.click('#voile [data-a="annuler-fen"]');
  cas("annulé, le bien reste", donnees().annonces.some((a) => a.slug === slug) && await page.locator(".f-titre").count() === 1);
  cas("« Voir sur le site » est sur la ligne de la référence", await page.locator(".f-puces .voir-site").count() === 1);
  await page.setViewportSize({ width: 1280, height: 800 });
  cas("à 1280 px, le haut de la fiche tient sur une ligne", await page.evaluate(() => document.querySelector(".f-haut").getBoundingClientRect().height < 60));
  await page.setViewportSize({ width: 1440, height: 900 });
  cas("l'adresse n'est plus sous le titre", await page.locator(".f-tete .f-adresse").count() === 0 && !(await page.textContent(".f-tete")).includes(donnees().annonces.find((a) => a.slug === slug).adresse));
  await page.click('[data-a="modifier"]');
  await page.click('[data-a="partie-form"][data-v="textes"]');
  cas("plus de champ « Accroche »", await page.locator("#ch-accroche").count() === 0 && await page.locator("#ch-description").count() === 1);
  await page.fill("#ch-titre", "Titre changé dans le navigateur");
  await page.click("#form-ok");
  await toast("Enregistré");
  cas("le titre s'enregistre", donnees().annonces.find((a) => a.slug === slug).titre === "Titre changé dans le navigateur");
  cas("la fiche montre le nouveau titre", (await page.textContent(".f-titre")) === "Titre changé dans le navigateur");
  const premiere = await page.evaluate((x) => { const p = bienDe(x).description.find((d) => typeof d === "string") || ""; return p; }, slug);
  cas("l'ancienne accroche est remplacée par le début de la description", premiere.startsWith(donnees().annonces.find((a) => a.slug === slug).accroche));

  console.log("Commission, PDF, retour, archives");
  await page.click('[data-a="panneau"][data-v="Propriétaire"]').catch(() => {});
  await page.click('[data-a="proprietaire"]');
  await page.fill("#p-commission", "2,5");
  await page.click('[data-a="proprietaire-ok"]');
  await toast("Enregistré");
  // Le « Enregistré » du titre peut encore être affiché : c'est la valeur sur la fiche qu'on attend.
  cas("la commission reçue s'enregistre et se lit sur la fiche", await page.waitForFunction(() => document.querySelector(".fiche-proprio")?.textContent.includes("2,5 %"), null, { timeout: 8000 }).then(() => true, () => false));
  {
    // V2.5.0 (Greg, 10.12.2026) : « PDF ↓ » en tête de fiche, quatre fiches (FR, EN, avec coordonnées ou anonyme).
    console.log("PDF ↓");
    cas("plus de lien « Télécharger le PDF » sous le titre", !(await page.textContent(".f-puces")).includes("Télécharger le PDF"));
    const tete = await page.evaluate(() => [...document.querySelectorAll(".f-haut > button:not([hidden])")].filter((e) => e.offsetParent).map((e) => e.dataset.a));
    cas("« PDF ↓ » à gauche de « Effacer », « Modifier l’annonce » a quitté la tête",
      tete.indexOf("pdf-menu") >= 0 && tete.indexOf("pdf-menu") === tete.indexOf("effacer") - 1 && !tete.includes("modifier")
      && (await page.textContent("#pdf-bouton")).trim() === (await page.evaluate(() => allume("apparence")) ? "PDF" : "PDF ↓"));
    await page.click("#pdf-bouton");
    await page.waitForSelector(".menu-pdf");
    const menu = await page.evaluate(() => ({
      titre: document.querySelector(".menu-pdf-tete b").textContent, sous: document.querySelector(".menu-pdf-tete .sous").textContent,
      langues: [...document.querySelectorAll(".menu-pdf .pdf-langue")].map((l) => l.textContent),
      liens: [...document.querySelectorAll(".menu-pdf a.pdf-tuile")].map((a) => ({ href: a.getAttribute("href"), lib: a.querySelector(".pdf-lib").textContent, a: a.dataset.a, logo: !!a.querySelector(".pdf-bandeau img") })),
      focus: document.activeElement?.classList.contains("pdf-tuile"), ouvert: document.querySelector("#pdf-bouton").getAttribute("aria-expanded") }));
    cas("le menu : « Fiche PDF » et le nom du bien, « FR Français » puis « EN Anglais »", menu.titre === "Fiche PDF" && menu.sous === await page.evaluate((x) => bienDe(x).titre, slug)
      && menu.langues.join("|") === "FRFrançais|ENAnglais" && menu.focus && menu.ouvert === "true");
    const attendus = [["marque", "fr", "Avec coordonnées"], ["anonyme", "fr", "Anonyme"], ["marque", "en", "Avec coordonnées"], ["anonyme", "en", "Anonyme"]];
    cas("quatre liens vers la route PDF, dans l'ordre, avec data-a=\"pdf-prepare\" ; le logo seulement avec coordonnées",
      menu.liens.length === 4 && menu.liens.every((l, k) => l.href === `/api/gestion/annonces/${slug}/pdf?version=${attendus[k][0]}&langue=${attendus[k][1]}`
        && l.lib === attendus[k][2] && l.a === "pdf-prepare" && l.logo === (attendus[k][0] === "marque")));
    await page.keyboard.press("Escape");
    cas("Échap ferme le menu et rend le focus au bouton", await page.locator(".menu-pdf").count() === 0
      && await page.evaluate(() => document.activeElement?.id === "pdf-bouton" && document.activeElement.getAttribute("aria-expanded") === "false"));
    await page.click("#pdf-bouton");
    const [telechargement] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.click(".menu-pdf a.pdf-tuile >> nth=3")]);
    const octets = fs.readFileSync(await telechargement.path());
    cas("la fiche anonyme en anglais arrive en fichier, le menu se ferme", octets.subarray(0, 5).toString() === "%PDF-" && octets.length > 20000
      && pdfsComposes.at(-1).version === "anonyme" && pdfsComposes.at(-1).langue === "en" && await page.locator(".menu-pdf").count() === 0);
    cas("la fin du téléchargement est dite", await toast("PDF téléchargé"));
    // Rouvrir « PDF ↓ » et recliquer pendant la préparation ne lance pas un second PDF.
    let demandes = 0, lacher;
    const retenu = new Promise((r) => { lacher = r; });
    await page.route(`**/api/gestion/annonces/${slug}/pdf?*`, async (route) => { demandes++; await retenu; return route.continue(); });
    const fin = page.waitForEvent("download", { timeout: 60000 });
    await page.click("#pdf-bouton");
    await page.click(".menu-pdf a.pdf-tuile >> nth=2");
    await page.click("#pdf-bouton");
    await page.click(".menu-pdf a.pdf-tuile >> nth=2");
    await page.waitForTimeout(300);
    lacher();
    await fin;
    cas("un second clic pendant la préparation ne relance pas le PDF", demandes === 1);
    await page.unroute(`**/api/gestion/annonces/${slug}/pdf?*`);
    await toast("PDF téléchargé");
    socleEnPanne = true;
    await page.click("#pdf-bouton");
    await page.click(".menu-pdf a.pdf-tuile >> nth=0");
    cas("si Alix échoue, Greg lit pourquoi, sans quitter la fiche", await toast("Réessayez dans un instant") && await page.locator(".f-titre").count() === 1);
    socleEnPanne = false;
    await page.click("#pdf-bouton");
    await page.click(".f-titre");
    cas("un clic à côté ferme le menu", await page.locator(".menu-pdf").count() === 0);
  }
  {
    // La fiche bilingue : la bascule sert à lire et à modifier, et reste d'un bien à l'autre.
    console.log("Fiche bilingue");
    await page.click('[data-a="langue"][data-v="en"]');
    const b = await page.evaluate((x) => ({ en: bienDe(x).en, fr: bienDe(x).titre, blocs: bienDe(x).description.length }), slug);
    cas("en anglais, le grand titre est le titre anglais", (await page.textContent(".f-titre")) === b.en.titre && b.en.titre !== b.fr
      && await page.getAttribute(".f-titre", "lang") === "en");
    cas("« Modifier » à côté de la bascule de Présentation", await page.locator('.bloc-tete .pres-actions [data-a="modifier"]').count() === 1);
    const autre = await page.evaluate((x) => BIENS.find((y) => y.site === "geneve" && y.slug !== x && y.en.titre && y.statut !== "archivee").slug, slug);
    await page.evaluate((x) => A.retour() || A.ouvrir(x), autre);
    await page.waitForSelector(".f-titre");
    cas("la langue reste d'un bien à l'autre", await page.getAttribute('[data-a="langue"][data-v="en"]', "aria-pressed") === "true"
      && (await page.textContent(".f-titre")) === await page.evaluate((x) => bienDe(x).en.titre, autre));
    await page.evaluate((x) => A.ouvrir(x), slug);
    await page.waitForSelector(".f-titre");
    await page.click('.pres-actions [data-a="modifier"]');
    const form = await page.evaluate(() => ({ titre: document.querySelector("#f-titre").textContent, champTitre: document.querySelector("#ch-titre").value,
      blocs: [...document.querySelectorAll("#ch-description > *")].map((e) => e.innerText.trim()), editeur: !!document.querySelector("#ch-description"), plusieursCadres: document.querySelectorAll("#voile textarea").length,
      outils: !!document.querySelector("#voile .editeur-outils"), onglets: [...document.querySelectorAll('#voile [data-a="partie-form"]')].map((o) => o.textContent + (o.getAttribute("aria-current") ? "*" : "")).join("|") }));
    const premier = b.en.description[0];
    cas("Modifier en anglais : « Modifier l’annonce, anglais », rempli depuis b.en, un seul cadre comme en français, avec les outils, les onglets, ouvert sur « Les textes »",
      form.titre === "Modifier l’annonce, anglais" && form.champTitre === b.en.titre && form.blocs.length === b.blocs
      && form.blocs[0] === (typeof premier === "string" ? premier : Array.isArray(premier[1]) ? premier[1].join("\n") : premier[1]).trim()
      && form.editeur && form.outils && !form.plusieursCadres && form.onglets === "Prix|Les textes*|Le bien");
    const corps = [];
    const surPut = (r) => { if (r.method() === "PUT" && r.url().endsWith(`/annonces/${slug}`)) corps.push(r.postDataJSON()); };
    page.on("request", surPut);
    await page.fill("#ch-titre", "A light-filled home, rewritten by hand");
    await page.click("#form-ok");
    await toast("Enregistré");
    page.off("request", surPut);
    const champs = corps.at(-1)?.champs || {};
    cas("le titre anglais seul changé : `en` n'envoie que le titre", Object.keys(champs).join() === "en"
      && Object.keys(champs.en).join() === "titre" && champs.en.titre === "A light-filled home, rewritten by hand");
    // L'accroche suit la première phrase de la description anglaise : envoyée seulement quand celle-ci change.
    const [k0, k1] = await page.evaluate((x) => { const d = bienDe(x).en.description, p = d.findIndex((e) => typeof e === "string" && e.trim());
      return [p, d.findIndex((e, k) => k > p && typeof e === "string")]; }, slug);
    const enregistrerEn = async (k, texte) => {
      await page.click('.pres-actions [data-a="modifier"]');
      await page.waitForSelector("#voile #ch-description");
      const n = corps.length;
      page.on("request", surPut);
      await page.evaluate(([k, t]) => { const ed = document.querySelector("#ch-description"); ed.children[k].textContent = t; ed.dispatchEvent(new Event("input", { bubbles: true })); }, [k, texte]);
      await page.click("#form-ok");
      await page.waitForFunction(() => !document.querySelector("#voile #ch-description"));
      page.off("request", surPut);
      return corps.length > n ? corps.at(-1).champs.en : null;
    };
    if (k1 > 0) {
      const sansAccroche = await enregistrerEn(k1, "A later paragraph, changed by hand.");
      cas("un bloc après la première phrase changé : la description part, pas l'accroche", !!sansAccroche
        && Array.isArray(sansAccroche.description) && !("accroche" in sansAccroche) && !("titre" in sansAccroche));
    }
    const avecAccroche = await enregistrerEn(k0, "A brand new opening sentence for the English listing. The rest follows.");
    cas("la première phrase changée : l'accroche part avec la description", !!avecAccroche
      && avecAccroche.accroche === "A brand new opening sentence for the English listing." && Array.isArray(avecAccroche.description));
    cas("l'anglais change, le français reste", donnees().annonces.find((a) => a.slug === slug).en.titre === "A light-filled home, rewritten by hand"
      && donnees().annonces.find((a) => a.slug === slug).titre === b.fr);
    // En anglais, « Le bien » donne les mêmes chiffres qu'en français (Greg, 18.12.2026 : les chambres introuvables sur « Anglais »).
    await page.click('.pres-actions [data-a="modifier"]');
    await page.click('#voile [data-a="partie-form"][data-v="bien"]');
    await page.waitForSelector("#voile #ch-chambres");
    const chambresAvant = await page.evaluate((x) => bienDe(x).chambres ?? null, slug), chambres = (chambresAvant ?? 0) + 1;
    page.on("request", surPut);
    await page.fill("#ch-chambres", String(chambres));
    await page.click("#form-ok");
    await page.waitForFunction(() => !document.querySelector("#voile #ch-chambres"));
    page.off("request", surPut);
    const champsBien = corps.at(-1)?.champs || {};
    cas("en anglais, « Le bien » enregistre les chambres seules, sans toucher aux textes", Object.keys(champsBien).join() === "chambres" && champsBien.chambres === chambres
      && donnees().annonces.find((a) => a.slug === slug).en.titre === "A light-filled home, rewritten by hand");
    // Le titre anglais et un chiffre changés ensemble : un seul envoi, `en` et le chiffre côte à côte.
    await page.click('.pres-actions [data-a="modifier"]');
    await page.waitForSelector("#voile #ch-titre");
    page.on("request", surPut);
    await page.fill("#ch-titre", "A light-filled home, with its rooms");
    await page.click('#voile [data-a="partie-form"][data-v="bien"]');
    await page.waitForSelector("#voile #ch-sdb");
    const sdb = ((await page.evaluate((x) => bienDe(x).sdb ?? null, slug)) ?? 0) + 1;
    await page.fill("#ch-sdb", String(sdb));
    await page.click("#form-ok");
    await page.waitForFunction(() => !document.querySelector("#voile #ch-sdb"));
    page.off("request", surPut);
    const ensemble = corps.at(-1)?.champs || {};
    const apres = donnees().annonces.find((a) => a.slug === slug);
    cas("en anglais, le titre et les salles de bains partent ensemble et s'enregistrent", Object.keys(ensemble).sort().join() === "en,sdb"
      && ensemble.en.titre === "A light-filled home, with its rooms" && ensemble.sdb === sdb && apres.en.titre === "A light-filled home, with its rooms" && apres.titre === b.fr);

    // Le bandeau des passages à revoir, en anglais comme en français ; « Retraduire » et « Garder » envoient ces passages.
    const poser = (revoir) => page.evaluate(([x, r]) => { bienDe(x).en.revoir = r; rendreGarder(); }, [slug, revoir]);
    await poser({ titre: true, description: [0, 2] });
    cas("bandeau : « 3 passages en anglais à revoir », « Retraduire » et « Garder »", (await page.textContent(".revoir-texte")) === "3 passages en anglais à revoir"
      && (await page.textContent('.revoir [data-a="en-retraduire"]')) === "Retraduire" && (await page.textContent('.revoir [data-a="en-garder"]')) === "Garder");
    await page.click('[data-a="langue"][data-v="fr"]');
    cas("le bandeau reste en français", await page.locator(".revoir").count() === 1);
    await poser({ accroche: true });
    cas("au singulier : « 1 passage en anglais à revoir »", (await page.textContent(".revoir-texte")) === "1 passage en anglais à revoir");
    await poser({});
    cas("rien à revoir : pas de bandeau", await page.locator(".revoir").count() === 0);
    const envoyes = {};
    await page.route(`**/api/gestion/annonces/${slug}/*`, async (route) => {
      const u = route.request().url(), quoi = /\/(traduire|garder)$/.exec(u)?.[1];
      if (!quoi || route.request().method() !== "POST") return route.continue();
      envoyes[quoi] = route.request().postDataJSON();
      const annonce = JSON.parse(JSON.stringify(donnees().annonces.find((a) => a.slug === slug)));
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ annonce }) });
    });
    await poser({ titre: true, description: [1] });
    await page.click('.revoir [data-a="en-garder"]');
    await page.waitForFunction(() => !document.querySelector(".revoir"));
    cas("« Garder » envoie les passages à revoir et le bandeau disparaît", JSON.stringify(envoyes.garder) === JSON.stringify({ passages: ["titre", 1] }));
    await poser({ accroche: true, description: [0] });
    await page.click('.revoir [data-a="en-retraduire"]');
    await page.waitForFunction(() => !document.querySelector(".revoir"));
    cas("« Retraduire » envoie les passages à revoir", JSON.stringify(envoyes.traduire) === JSON.stringify({ passages: ["accroche", 0] }));
    await page.unroute(`**/api/gestion/annonces/${slug}/*`);
  }
  {
    // Documents : vignettes (V2.5.0), groupes « Sur le site » et « Interne » (V2.4.0), aperçu plein écran.
    console.log("Documents");
    const PANNEAU = '.panneau:has([data-a="ajouter-document"])';
    const pdfOctets = Buffer.from("%PDF-1.7\n" + "%".repeat(2400));
    const xlsxOctets = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(40000, 1)]);
    const groupes = () => page.evaluate((sel) => [...document.querySelectorAll(`${sel} .doc-groupe`)].map((g) => ({
      titre: g.querySelector(".doc-etiquette").textContent,
      tuiles: [...g.querySelectorAll(".tuile")].map((t) => ({ titre: t.querySelector(".tuile-titre").textContent, label: t.querySelector(".tuile-ouvrir").getAttribute("aria-label"),
        badge: t.querySelector(".tuile-badge")?.textContent || "", logo: t.querySelector(".tuile-logo")?.getAttribute("src") || "" })),
      envois: [...g.querySelectorAll(".doc-envoi")].map((l) => ({ titre: l.querySelector("b").textContent, sous: l.querySelector(".sous").textContent })) })), PANNEAU);
    const chiffre = () => page.evaluate((sel) => +(document.querySelector(`${sel} sup`)?.textContent || 0), PANNEAU);
    const interne = () => [...R2.objets.keys()].filter((k) => k.startsWith(`interne/${slug}/`));
    const nPublics = () => (donnees().annonces.find((a) => a.slug === slug).documents || []).length;

    const sansDoc = await page.evaluate(() => (BIENS.find((b) => !b.pdf.length && b.site === "geneve") || {}).slug);
    if (sansDoc) {
      await page.evaluate((x) => A.ouvrir(x), sansDoc);
      await page.waitForSelector(".f-titre");
      cas("Documents vide : une seule ligne, aucun groupe", (await page.textContent(`${PANNEAU} .non`)).trim() === "Aucun document, par exemple une plaquette, des plans ou un mandat."
        && await page.locator(`${PANNEAU} .doc-groupe`).count() === 0);
    }
    await page.evaluate((x) => A.ouvrir(x), slug);
    await page.waitForSelector(".f-titre");
    const publics0 = nPublics();
    cas("« Ajouter » en tête du panneau Documents", (await page.textContent(`${PANNEAU} .panneau-tete .btn`)).trim() === "Ajouter");
    cas("le choix de fichiers accepte PDF, images, vidéos et Office", /application\/pdf/.test(await page.getAttribute("#fichier-pdf", "accept"))
      && /\.docx/.test(await page.getAttribute("#fichier-pdf", "accept")) && /video\/mp4/.test(await page.getAttribute("#fichier-pdf", "accept")));
    const g0 = await groupes();
    cas("les fiches générées ont quitté Documents ; « Sur le site » seulement s'il y a des documents publics",
      await page.locator(`${PANNEAU} a[data-a="pdf-prepare"]`).count() === 0 && !g0.some((g) => g.titre === "Interne")
      && (publics0 ? g0[0]?.titre === "Sur le site" && g0[0].tuiles.length === publics0 : !g0.length));

    await page.route("**/pieces?*", async (r) => { await new Promise((ok) => setTimeout(ok, 400)); await r.continue(); });
    await page.setInputFiles("#fichier-pdf", [
      { name: "plan_du_bien.pdf", mimeType: "application/pdf", buffer: pdfOctets },
      { name: "piege.html", mimeType: "text/html", buffer: Buffer.from("<script>alert(1)</script>") },
      { name: "budget-travaux.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: xlsxOctets },
    ]);
    const enCours = await groupes();
    cas("les envois paraissent tout de suite dans « Interne », avec « Envoi… » et une jauge",
      enCours.find((g) => g.titre === "Interne")?.envois.length === 3 && enCours.find((g) => g.titre === "Interne").envois.every((l) => l.sous === "Envoi…")
      && await page.locator(`${PANNEAU} .doc-envoi .jauge`).count() === 3);
    // Sur la CI, les trois envois dépassent parfois les 8 s du toast (vu le 16.12.2026) : on attend d'abord que plus
    // aucune ligne ne soit en cours d'envoi, puis le toast, qui paraît au même moment.
    const envoisFinis = await page.waitForFunction((sel) => !document.querySelector(`${sel} .doc-envoi:not(.refuse)`),
      PANNEAU, { timeout: 30000 }).then(() => true, () => false);
    cas("à la fin : « 2 documents ajoutés. »", envoisFinis && await toast("2 documents ajoutés.").catch(() => false));
    await page.unroute("**/pieces?*");
    const g1 = await groupes(), in1 = g1.find((g) => g.titre === "Interne") || { tuiles: [], envois: [] };
    cas("les deux fichiers reconnus sont dans « Interne », en vignettes, dans l'ordre de dépôt", in1.tuiles.length === 2 && /plan du bien/i.test(in1.tuiles[0].titre) && /budget travaux/i.test(in1.tuiles[1].titre));
    cas("PDF : badge rouge « PDF » ; Excel : son logo local ; genre et poids lus par les lecteurs d'écran",
      in1.tuiles[0].badge === "PDF" && in1.tuiles[1].logo === "icones/excel.svg" && /, PDF, \d+ Ko$/.test(in1.tuiles[0].label) && /, Excel, \d+ Ko$/.test(in1.tuiles[1].label));
    // Le logo part avec la vignette : sur la CI, il arrive parfois après elle (vu le 24.12.2026).
    cas("le logo Excel se charge", await page.waitForFunction((sel) => { const i = document.querySelector(`${sel} .tuile-logo`); return !!i && i.complete && i.naturalWidth > 0; }, PANNEAU, { timeout: 5000 }).then(() => true, () => false));
    cas("la page web refusée garde sa ligne avec la raison du serveur", /pas accepté/.test(in1.envois[0]?.sous || "") && await page.locator(`${PANNEAU} .doc-envoi.refuse [data-a="doc-envoi-effacer"]`).count() === 1);
    await page.click(`${PANNEAU} [data-a="doc-envoi-effacer"]`);
    cas("la ligne refusée s'efface d'un clic", await page.locator(`${PANNEAU} .doc-envoi`).count() === 0);
    cas("le chiffre du panneau compte les deux groupes", await chiffre() === publics0 + 2);
    cas("le serveur a gardé deux pièces internes, sans toucher aux documents publics", interne().length === 2 && nPublics() === publics0);
    cas("vignettes carrées, trois par ligne sur ordinateur", await page.evaluate((sel) => {
      const g = document.querySelector(`${sel} .tuiles`), v = g.querySelector(".tuile-visuel").getBoundingClientRect();
      return getComputedStyle(g).gridTemplateColumns.split(" ").length === 3 && Math.abs(v.width - v.height) < 1.5;
    }, PANNEAU));
    await page.mouse.move(5, 5);
    const tuile = (re) => page.locator(`${PANNEAU} .tuile`, { hasText: re });
    const opacite = (re) => tuile(re).locator(".tuile-x").evaluate((x) => +getComputedStyle(x).opacity);
    cas("au repos, aucune croix visible", await opacite(/plan du bien/i) === 0);
    await tuile(/plan du bien/i).hover();
    await page.waitForTimeout(260);
    cas("au survol : un contour et la croix en haut à droite", await opacite(/plan du bien/i) === 1
      && await tuile(/plan du bien/i).locator(".tuile-visuel").evaluate((v) => getComputedStyle(v).boxShadow !== "none" && !/transparent|rgba\(0, 0, 0, 0\)/.test(getComputedStyle(v).boxShadow)));

    // L'aperçu plein écran, ouvert au clavier, fermé par Échap : le focus revient à la vignette.
    await tuile(/plan du bien/i).locator(".tuile-ouvrir").focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector("#voile .apercu-plein");
    const ap = await page.evaluate(() => ({ src: document.querySelector("#voile iframe.ap-pdf")?.getAttribute("src") || "", titre: document.querySelector("#ap-titre").textContent,
      pos: document.querySelector(".ap-pos")?.textContent || "", dl: document.querySelector(".ap-telecharger")?.getAttribute("href") || "", dlTexte: document.querySelector(".ap-telecharger")?.textContent,
      retirer: document.querySelector('.apercu-plein [data-a="doc-retirer"]')?.textContent, site: document.querySelector('.apercu-plein [data-a="doc-publier"]')?.textContent,
      fond: getComputedStyle(document.querySelector("#voile")).backgroundColor, role: document.querySelector(".apercu-plein").getAttribute("role"), focus: document.activeElement?.classList.contains("ap-fermer") }));
    cas("aperçu au clavier : le PDF affiché, le titre, « Télécharger ↓ », « Retirer », « Mettre sur le site », fond nuit",
      /\/pieces\//.test(ap.src) && /plan du bien/i.test(ap.titre) && /telecharger=1/.test(ap.dl) && ap.dlTexte === (await page.evaluate(() => allume("apparence")) ? "Télécharger" : "Télécharger ↓") && ap.retirer === "Retirer"
      && ap.site === "Mettre sur le site" && ap.fond === "rgb(12, 24, 54)" && ap.role === "dialog" && ap.focus);
    cas("le tableur n'a pas d'aperçu : il n'est pas parmi les documents qu'on fait défiler", await page.evaluate(() => APERCU.cles.every((c) => {
      const i = c.indexOf(":"); return documentDe(bienDe(S.bien), c.slice(0, i), c.slice(i + 1)).genre !== "Excel"; })));
    await page.keyboard.press("Escape");
    cas("Échap ferme l'aperçu, le focus revient à la vignette", await page.locator("#voile .apercu-plein").count() === 0
      && await page.evaluate(() => document.activeElement?.classList.contains("tuile-ouvrir") && /plan du bien/i.test(document.activeElement.getAttribute("aria-label"))));
    // Renommer depuis l'aperçu.
    await tuile(/plan du bien/i).locator(".tuile-ouvrir").click();
    await page.click('.apercu-plein [data-a="ap-renommer"]');
    cas("Renommer : le français seul pour une pièce interne", await page.locator("#ap-titre-fr").count() === 1 && await page.locator("#ap-titre-en").count() === 0);
    await page.fill("#ap-titre-fr", "Plan du rez");
    await page.press("#ap-titre-fr", "Enter");
    await toast("Enregistré");
    cas("le titre se change depuis l'aperçu", (await groupes()).find((g) => g.titre === "Interne").tuiles.some((t) => t.titre === "Plan du rez")
      && (await page.textContent("#ap-titre")) === "Plan du rez");
    await page.click('.apercu-plein [data-a="doc-publier"]');
    await toast("Sur le site.");
    const g2 = await groupes();
    cas("« Mettre sur le site » : le PDF passe dans « Sur le site » et dans l'annonce",
      g2.find((g) => g.titre === "Sur le site")?.tuiles.some((t) => t.titre === "Plan du rez") && nPublics() === publics0 + 1 && interne().length === 1);
    // Un document du site : Renommer a un champ anglais à côté du français, gardé tel quel.
    await tuile("Plan du rez").locator(".tuile-ouvrir").click();
    await page.click('.apercu-plein [data-a="ap-renommer"]');
    cas("Renommer un document du site : un champ anglais à côté du français", await page.locator("#ap-titre-en").count() === 1);
    const corpsDoc = [];
    const surDoc = (r) => { if (r.method() === "PUT" && r.url().endsWith(`/annonces/${slug}/documents`)) corpsDoc.push(r.postDataJSON()); };
    page.on("request", surDoc);
    await page.fill("#ap-titre-en", "Ground floor plan");
    await page.click('.apercu-plein [data-a="ap-renommer-ok"]');
    await toast("Enregistré");
    page.off("request", surDoc);
    cas("le titre anglais part tel quel (titreEn)", corpsDoc.at(-1)?.titreEn === "Ground floor plan" && corpsDoc.at(-1)?.titre === "Plan du rez");
    cas("un document public : « Retirer du site » dans l'aperçu", await page.locator('.apercu-plein [data-a="doc-depublier"]').count() === 1);
    await page.click('.apercu-plein [data-a="doc-depublier"]');
    await toast("Retiré du site.");
    cas("« Retirer du site » : il revient dans « Interne », hors de l'annonce",
      (await groupes()).find((g) => g.titre === "Interne")?.tuiles.some((t) => t.titre === "Plan du rez") && nPublics() === publics0 && interne().length === 2);

    // Un tableur : pas d'aperçu, le clic télécharge.
    const [dlTableur] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), tuile(/budget travaux/i).locator(".tuile-ouvrir").click()]);
    cas("un tableur : pas d'aperçu, le clic le télécharge", await page.locator("#voile .apercu-plein").count() === 0 && /xlsx$/.test(dlTableur.suggestedFilename()));
    await tuile(/budget travaux/i).hover();
    await tuile(/budget travaux/i).locator(".tuile-x").click();
    cas("la croix demande confirmation, le titre dessous", (await page.textContent("#f-titre")) === "Retirer le document ?"
      && /budget travaux/i.test(await page.textContent("#voile .f-entete-fen p")));
    await page.click('#voile [data-a="doc-retirer-ok"]');
    await toast("Document retiré.");
    cas("retiré : hors de la liste et de R2", interne().length === 1 && !(await groupes()).some((g) => g.tuiles.some((t) => /budget travaux/i.test(t.titre))));

    // Deux aperçus : ← et → passent de l'un à l'autre, la position suit.
    await page.evaluate(({ sel, octets }) => {
      const t = new DataTransfer();
      t.items.add(new File([new Uint8Array(octets)], "mandat.pdf", { type: "application/pdf" }));
      const p = document.querySelector(sel);
      p.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: t }));
      p.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: t }));
    }, { sel: `${PANNEAU} .panneau-corps`, octets: [...pdfOctets] });
    cas("glissé sur le panneau : « Document ajouté. »", await toast("Document ajouté.") && interne().length === 2);
    await tuile("Plan du rez").locator(".tuile-ouvrir").click();
    const total = await page.evaluate(() => APERCU.cles.length);
    const pos0 = await page.textContent(".ap-pos");
    await page.keyboard.press("ArrowRight");
    const pos1 = await page.textContent(".ap-pos");
    cas(`aperçu : position « n / ${total} », → passe au suivant`, total >= 2 && pos0 !== pos1 && new RegExp(`/ ${total}$`).test(pos1));
    await page.keyboard.press("ArrowLeft");
    cas("← revient", (await page.textContent(".ap-pos")) === pos0);
    await page.click('.apercu-plein [data-a="fermer"]');
    cas("« × » ferme l'aperçu", await page.locator("#voile .apercu-plein").count() === 0);
    for (const re of [/mandat/i, "Plan du rez"]) {
      await tuile(re).hover();
      await tuile(re).locator(".tuile-x").click();
      await page.click('#voile [data-a="doc-retirer-ok"]');
      await toast("Document retiré.");
    }
    // Le toast du premier retrait est encore là au second : on attend la grille redessinée, pas le toast.
    const sansInterne = await page.waitForFunction((sel) => ![...document.querySelectorAll(`${sel} .doc-etiquette`)].some((e) => e.textContent === "Interne"),
      PANNEAU, { timeout: 8000 }).then(() => true, () => false);
    cas("le dernier document interne retiré, « Interne » disparaît", sansInterne && interne().length === 0);
  }
  {
    // Vidéos (Greg, 16.12.2026 : un .mov de 219 Mo refusé) : en parties, avec la ligne « Envoi… » et la jauge de Documents.
    // Le serveur coupe en parties de 50 Mo ; ici, la réponse d'ouverture est retouchée à 1000 octets pour en voir trois.
    console.log("Vidéos");
    const PANNEAU = '.panneau:has([data-a="ajouter-video"])';
    const videos = () => donnees().annonces.find((a) => a.slug === slug).videos || [];
    const avant = videos().length, parties = [];
    const ouverture = (u) => u.pathname.endsWith(`/annonces/${slug}/videos/envoi`) && !u.search;
    const partie = (u) => u.pathname.endsWith(`/annonces/${slug}/videos/envoi`) && u.searchParams.has("partie");
    await page.route(ouverture, async (r) => {
      if (r.request().method() !== "POST") return r.continue();
      const rep = await r.fetch();
      await r.fulfill({ response: rep, json: { ...(await rep.json()), taille: 1000 } });
    });
    await page.route(partie, async (r) => { parties.push(r.request().postDataBuffer()?.length); await new Promise((ok) => setTimeout(ok, 300)); await r.continue(); });
    await page.setInputFiles("#fichier-video", [{ name: "visite.mov", mimeType: "video/quicktime", buffer: Buffer.alloc(2500, 7) }]);
    cas("la vidéo paraît tout de suite dans Vidéos, avec « Envoi… » et une jauge",
      await page.locator(`${PANNEAU} .doc-envoi .jauge`).count() === 1 && (await page.textContent(`${PANNEAU} .doc-envoi .sous`)).trim() === "Envoi…");
    const fini = await page.waitForFunction((sel) => !document.querySelector(`${sel} .doc-envoi`), PANNEAU, { timeout: 30000 }).then(() => true, () => false);
    cas("à la fin : « Vidéo ajoutée. »", fini && await toast("Vidéo ajoutée.").catch(() => false));
    const v = videos().at(-1) || [];
    cas("elle est partie en trois parties, dans l'ordre, et s'est inscrite avec son titre",
      JSON.stringify(parties) === "[1000,1000,500]" && videos().length === avant + 1 && /-video-[0-9a-f]{6}\.mov$/.test(v[0]) && v[1] === "visite"
      && R2.objets.get(`videos/${v[0]}`)?.octets.length === 2500 && await page.locator(`${PANNEAU} .tuiles-videos .tuile`).count() === avant + 1);
    await page.unroute(ouverture);
    await page.unroute(partie);
  }
  await page.click('[data-a="retour"]');
  cas("en sortant d'un bien, la liste est sur ce bien, pas tout en haut", await page.evaluate((x) => {
    const el = document.querySelector(`#vue [data-a="ouvrir"][data-v="${x}"]`), r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight && (document.getElementById("plan").scrollTop > 0 || scrollY > 0);
  }, slug));
  const aArchiver = await page.evaluate((x) => BIENS.find((b) => b.site === "geneve" && b.statut === "enligne" && b.photos.length && b.slug !== x).slug, slug);
  await page.evaluate((x) => A.ouvrir(x), aArchiver);
  await page.waitForSelector(".f-titre");
  await page.click('[data-a="visi"][data-v="archivee"]');
  await toast("archivé");
  cas("Archiver, d'un clic : le bien sort du site et reste dans la gestion", (donnees().masquees || []).some((a) => a.slug === aArchiver && a.archivee));
  await page.click('[data-a="retour"]');
  cas("il n'est plus dans Genève", await page.locator(`#vue [data-v="${aArchiver}"]`).count() === 0);
  await page.click('#nav [data-a="aller-statut"][data-v="archivee"]');
  cas("l'onglet « Archivés » le montre directement", (await page.textContent("h1.titre-page")).trim() === "Archivés" && await page.locator(`#vue [data-v="${aArchiver}"]`).count() === 1);
  await page.click('#nav [data-a="aller-statut"][data-v="masquee"]');
  await page.click('#nav [data-a="aller-site"][data-v="dubai"]');
  await page.evaluate(() => { S.statut = "masquee"; rendre(); });
  cas("le filtre « Masquées » d'un site ne devient pas l'onglet", (await page.textContent("h1.titre-page")).trim() === "Dubaï"
    && await page.locator('#nav [data-a="aller-statut"][aria-current]').count() === 0);
  await page.click('#nav [data-a="aller-statut"][data-v="masquee"]');
  cas("l'onglet « Masqués » montre les biens masqués", (await page.textContent("h1.titre-page")).trim() === "Masqués" && await page.evaluate(() => filtrer().every((b) => b.statut === "masquee")));
  {
    // Les masqués ne se mêlent plus aux biens visibles (Greg, 21.12.2026) : ni dans un site, ni dans le Portefeuille, ni
    // dans leurs nombres ; la recherche les trouve encore, comme les archivés.
    // Un bien en ligne masqué ici, dans la page seulement : rien ne part au serveur.
    const masque = await page.evaluate(() => { const b = BIENS.find((x) => x.statut === "enligne"); b.statut = "masquee"; return { slug: b.slug, ref: b.ref, titre: b.titre }; });
    await page.click('#nav [data-a="aller-site"][data-v="tous"]');
    const p = await page.evaluate(() => ({ masques: filtrer().filter((b) => b.statut === "masquee").length, n: +document.querySelector('#nav [data-a="aller-site"][data-v="tous"] .num').textContent,
      attendu: BIENS.filter((b) => b.statut !== "masquee" && b.statut !== "archivee").length }));
    cas("les biens masqués ne sont plus dans le Portefeuille, ni dans son nombre", !!masque && p.masques === 0 && p.n === p.attendu, p);
    await page.evaluate((x) => { S.q = x; rendre(); }, masque.ref || masque.titre);
    cas("la recherche trouve encore un bien masqué", await page.evaluate((slug) => filtrer().some((b) => b.slug === slug), masque.slug));
    await page.evaluate((slug) => { S.q = ""; bienDe(slug).statut = "enligne"; rendre(); }, masque.slug);
  }
  await page.click('#nav [data-a="aller-site"][data-v="geneve"]');
  await page.evaluate((x) => A.ouvrir(x), slug);
  await page.waitForSelector(".f-titre");

  console.log("Les photos");
  const avant = donnees().annonces.find((a) => a.slug === slug).photos.length;
  await page.click('.f-photo [data-a="photos"]');
  await page.setInputFiles("#fichier-photos", { name: "salon.jpg", mimeType: "image/jpeg", buffer: Buffer.from([...JPEG, ...new Array(64).fill(0)]) });
  await toast("photo ajoutée");
  cas("une photo s'ajoute", donnees().annonces.find((a) => a.slug === slug).photos.length === avant + 1);
  const seconde = donnees().annonces.find((a) => a.slug === slug).photos[1][0];
  await page.click('#voile [data-a="photo-couverture"][data-v="1"]');
  await toast("Nouvelle couverture");
  await calme();
  // Retirer une photo ne fait plus attendre le serveur : elle disparaît tout de suite, l'envoi suit.
  const grille = () => page.locator("#voile .photo-carte").count();
  const avantRetrait = await grille();
  const tRetrait = Date.now();
  await page.click('#voile [data-a="photo-retirer"][data-v="2"]');
  const immediat = (await grille()) === avantRetrait - 1, duree = Date.now() - tRetrait;
  await calme();
  cas("une photo retirée disparaît sans attendre le serveur, et le serveur suit", immediat && donnees().annonces.find((a) => a.slug === slug).photos.length === avant);
  mesure(`une photo retirée disparaît tout de suite (${duree} ms)`, duree < 300);
  // Un envoi refusé : les photos reviennent, et le geste qui attendait derrière ne part pas.
  const avantEchec = donnees().annonces.find((a) => a.slug === slug).photos.map((p) => p[0]).join("|");
  let refuser = true;
  await page.route("**/api/gestion/annonces/*/photos", async (route) => {
    if (route.request().method() === "PUT" && refuser) { refuser = false; await new Promise((r) => setTimeout(r, 300)); return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ erreur: "Les photos de l'annonce ont changé entre-temps : relisez-les." }) }); }
    return route.continue();
  });
  await page.click('#voile [data-a="photo-retirer"][data-v="2"]');
  await page.click('#voile [data-a="photo-couverture"][data-v="3"]');
  await calme();
  await page.unroute("**/api/gestion/annonces/*/photos");
  cas("un rangement refusé : l'écran revient, le geste suivant ne part pas",
    donnees().annonces.find((a) => a.slug === slug).photos.map((p) => p[0]).join("|") === avantEchec
    && await page.evaluate((x) => bienDe(x).photos.map((p) => p.id).join("|"), slug) === avantEchec);
  cas("une autre photo passe en couverture", donnees().annonces.find((a) => a.slug === slug).photos[0][0] === seconde);
  // Greg retire les vieilles photos une à une et ajoute les nouvelles sans attendre le serveur (11.12.2026) : les
  // photos retirées ne reviennent pas, la nouvelle reste.
  const photosServeur = () => donnees().annonces.find((a) => a.slug === slug).photos.map((p) => p[0]);
  const photosEcran = () => page.evaluate((x) => bienDe(x).photos.map((p) => p.id), slug);
  await page.route("**/api/gestion/annonces/*/photos", async (route) => {
    await new Promise((r) => setTimeout(r, 400));
    return route.continue();
  });
  const avantMelange = photosServeur(), [vieille1, vieille2] = (await photosEcran()).slice(1, 3);
  await page.click('#voile [data-a="photo-retirer"][data-v="1"]');
  await page.setInputFiles("#fichier-photos", { name: "cuisine.jpg", mimeType: "image/jpeg", buffer: Buffer.from([...JPEG, ...new Array(80).fill(1)]) });
  await page.click('#voile [data-a="photo-retirer"][data-v="1"]');
  await calme();
  await page.unroute("**/api/gestion/annonces/*/photos");
  const apresMelange = photosServeur();
  cas("retirer, ajouter, retirer sans attendre : les vieilles photos ne reviennent pas, la nouvelle reste",
    !apresMelange.includes(vieille1) && !apresMelange.includes(vieille2) && apresMelange.some((f) => !avantMelange.includes(f))
    && (await photosEcran()).join("|") === apresMelange.join("|"));
  await page.click('#voile [data-a="fermer"]');

  console.log("Une nouvelle annonce");
  await page.click('[data-a="retour"]');
  await page.click('.filtres [data-a="creer"]');
  await page.fill("#ch-commune", "Vandœuvres");
  await page.click('#sugg .sugg[data-a="choisir-lieu"]');
  await page.click("#form-ok");
  await page.click("#ch-type-bouton");
  await page.click('.menu-deroulant .sugg[data-valeur="Villa"]');
  await page.fill("#ch-montant", "6500000");
  cas("le montant s'écrit avec ses espaces", (await page.inputValue("#ch-montant")) === "6 500 000");
  await page.fill("#ch-surface", "420");
  await page.click("#form-ok");
  cas("étape des textes : « Langue d’origine », Français par défaut", (await page.textContent('label[for="ch-langueOrigine-bouton"]')) === "Langue d’origine"
    && (await page.inputValue("#ch-langueOrigine")) === "fr" && await page.evaluate(() => [...document.querySelectorAll("#ch-langueOrigine option")].map((o) => o.textContent).join("|")) === "Français|Anglais");
  cas("écrite en anglais, la création le dit au serveur", await page.evaluate(() => champsCreation({ ...S.form, langueOrigine: "en" }).langueOrigine === "en" && !("langueOrigine" in champsCreation(S.form))));
  await page.fill("#ch-titre", "Villa d'architecte au calme");
  await page.click("#ch-description");
  await page.keyboard.type("Un premier paragraphe.");
  await page.click("#form-ok");
  await page.click('[data-a="creer-ok"]');
  await page.waitForSelector('#voile [data-a="creer-confirme"]');
  cas("l'écran « Créer cette annonce ? »", (await page.textContent("#f-titre")) === "Créer cette annonce ?");
  await page.click('[data-a="creer-confirme"]');
  await toast("Annonce créée");
  const creee = [...donnees().annonces, ...(donnees().masquees || [])].find((a) => a.titre === "Villa d'architecte au calme");
  cas("l'annonce est créée à Vandœuvres, en villa, au bon prix", !!creee && creee.localite === "Vandœuvres" && creee.categorie === "Villa" && /6’500’000/.test(creee.prix));
  cas("sa fiche s'ouvre", (await page.textContent(".f-titre")) === "Villa d'architecte au calme");
  cas("sans champ « Accroche », le site garde la première phrase de la description", creee.accroche === "Un premier paragraphe.");

  console.log("Les cas relevés à la relecture");
  const ouvrirFiche = async (slugFiche) => { await page.evaluate((x) => A.ouvrir(x), slugFiche); await page.waitForSelector(".f-titre"); };
  // Une adresse qui commence par le quartier (« Champel, 1206 Genève ») : la modification passe.
  const champel = donnees().annonces.find((a) => /^[A-Za-zÀ-ÿ-]+, \d{4} /.test(a.adresse) && a.photos.length).slug;
  await ouvrirFiche(champel);
  await page.click('[data-a="modifier"]');
  await page.fill("#ch-montant", "3 333 000");
  await page.click("#form-ok");
  await toast("Enregistré");
  cas("« Champel, 1206 Genève » : le prix s'enregistre", /3’333’000/.test(donnees().annonces.find((a) => a.slug === champel).prix));
  // Zéro place de parc reste un chiffre ; « 5,5 » pièces est refusé, pas changé en 55.
  await page.click('[data-a="modifier"]');
  await page.click('[data-a="partie-form"][data-v="bien"]');
  await page.fill("#ch-parkings", "0");
  await page.fill("#ch-pieces", "5,5");
  await page.click("#form-ok");
  cas("« 5,5 » pièces est refusé", /nombres entiers/.test(await page.textContent("#manque")));
  await page.fill("#ch-pieces", "");
  await page.click("#form-ok");
  await toast("Enregistré");
  // Zéro reste une ligne : « Parkings : 0 », ou le détail intérieur et extérieur s'il fait déjà zéro ; jamais retirée.
  const apresParc = donnees().annonces.find((a) => a.slug === champel);
  cas("zéro place de parc reste un chiffre", apresParc.details.some((d) => /^Parkings/.test(d[0]) && d[1] === "0") && apresParc.cles[3] === "0");
  // Le bâtiment (Greg, 21.12.2026) : neuf champs de plus dans « Le bien », enregistrés puis relus.
  console.log("Le bâtiment d'un bien");
  await page.click('[data-a="modifier"]');
  await page.click('[data-a="partie-form"][data-v="bien"]');
  cas("le m² d'un appartement indépendant n'apparaît qu'avec « Oui »", await page.locator("#ch-appartementM2").count() === 0);
  await page.fill("#ch-annee", "1985"); await page.fill("#ch-renovation", "2023");
  await page.click("#ch-chauffage");
  cas("au focus, le chauffage propose sa liste", await page.locator("#ch-chauffage-liste .sugg").count() >= 5 && (await page.getAttribute("#ch-chauffage", "aria-expanded")) === "true");
  await page.keyboard.type("rad");
  cas("la liste suit la frappe, le premier choix prêt", (await page.locator("#ch-chauffage-liste .sugg").allTextContents()).every((t) => /radiateurs/i.test(t)) && await page.locator("#ch-chauffage-liste .sugg.actif").count() === 1);
  await page.keyboard.press("Enter");
  cas("Entrée choisit « Radiateurs »", (await page.inputValue("#ch-chauffage")) === "Radiateurs" && await page.locator("#ch-chauffage-liste").isHidden());
  await page.click("#ch-energie");
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown");
  const deuxieme = await page.textContent("#ch-energie-liste .sugg.actif span");
  await page.keyboard.press("Enter");
  cas("les flèches descendent dans la liste de l'énergie", deuxieme === "Gaz" && (await page.inputValue("#ch-energie")) === "Gaz");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  cas("Échap ferme la liste, pas la fenêtre", await page.locator("#ch-energie-liste").isHidden() && await page.locator("#voile #form-ok").isVisible());
  await page.fill("#ch-utile", "320"); await page.fill("#ch-terrasse", "45");
  await page.click('[data-a="f-oui"][data-k="ascenseur"][data-v="oui"]');
  await page.click('[data-a="f-oui"][data-k="appartement"][data-v="oui"]');
  cas("« Oui » montre le m² à côté", await page.locator("#ch-appartementM2").isVisible());
  await page.fill("#ch-appartementM2", "80");
  await page.click('[data-a="f-oui"][data-k="dependance"][data-v="non"]');
  await page.click("#form-ok");
  await toast("Enregistré");
  const bati = donnees().annonces.find((a) => a.slug === champel);
  const lu = (l) => bati.details.find((d) => d[0] === l)?.[1];
  cas("les neuf champs s'enregistrent", lu("Année de construction") === "1985" && lu("Année de rénovation") === "2023" && lu("Chauffage") === "Radiateurs" && lu("Énergie") === "Gaz"
    && lu("Surface utile") === "320 m²" && lu("Surface de la terrasse") === "45 m²" && lu("Ascenseur") === "Oui" && lu("Appartement indépendant") === "80 m²" && lu("Dépendance") === "Non");
  // La grille de la fiche : pas de case vide avant le dernier rang, les valeurs d'un rang au même niveau (relecture du 21.12.2026).
  await page.locator(".specs .spec-mots").first().waitFor();
  const grilleSpecs = await page.evaluate(() => {
    const g = document.querySelector(".specs"), gap = parseFloat(getComputedStyle(g).columnGap), large = g.getBoundingClientRect().width, rangs = new Map();
    for (const x of g.querySelectorAll(".spec")) { const r = x.getBoundingClientRect(), k = Math.round(r.top); (rangs.get(k) || rangs.set(k, []).get(k)).push({ w: r.width, b: x.querySelector("b").getBoundingClientRect().bottom, l: x.querySelector("span").textContent }); }
    const l = [...rangs.values()];
    return { ok: l.slice(0, -1).every((r) => r.reduce((s, x) => s + x.w, 0) + (r.length - 1) * gap >= large - 2) && l.every((r) => r.every((x) => Math.abs(x.b - r[0].b) < 1.5)),
      detail: JSON.stringify(l.map((r) => r.map((x) => `${x.l}:${Math.round(x.w)}:${Math.round(x.b)}`))) };
  });
  cas("la fiche : aucune case vide, les valeurs d’un rang alignées", grilleSpecs.ok);
  if (!grilleSpecs.ok) console.log("       " + grilleSpecs.detail);
  if (process.env.CAPTURES) {
    await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelector(".specs").scrollIntoView({ block: "center" }));
    await capture("lot2-fiche-ordinateur-clair");
    await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
    await page.waitForTimeout(600);
    await capture("lot2-fiche-ordinateur-sombre");
    await page.evaluate(() => { delete document.documentElement.dataset.mode; });
  }
  await page.click('[data-a="modifier"]');
  await page.click('[data-a="partie-form"][data-v="bien"]');
  cas("rouvert, le formulaire les relit", (await page.inputValue("#ch-annee")) === "1985" && (await page.inputValue("#ch-chauffage")) === "Radiateurs" && (await page.inputValue("#ch-terrasse")) === "45"
    && (await page.getAttribute('[data-a="f-oui"][data-k="ascenseur"][data-v="oui"]', "aria-pressed")) === "true" && (await page.inputValue("#ch-appartementM2")) === "80"
    && (await page.getAttribute('[data-a="f-oui"][data-k="dependance"][data-v="non"]', "aria-pressed")) === "true");
  // Ouverte au bas de la fenêtre, la liste du chauffage se montre en entier au-dessus du pied (relecture du 21.12.2026).
  await page.evaluate(() => { const fen = document.querySelector("#voile .fenetre"), c = document.getElementById("ch-chauffage"), pied = fen.querySelector(".pied");
    fen.scrollTop += c.getBoundingClientRect().bottom - pied.getBoundingClientRect().top + 8; c.focus({ preventScroll: true }); });
  await page.waitForTimeout(700);
  const enEntier = await page.evaluate(() => { const b = document.getElementById("ch-chauffage-liste").getBoundingClientRect(), p = document.querySelector("#voile .pied").getBoundingClientRect(), f = document.querySelector("#voile .fenetre").getBoundingClientRect();
    return { ok: !document.getElementById("ch-chauffage-liste").hidden && b.bottom <= p.top + 1 && b.top >= f.top - 1, detail: JSON.stringify([b.top, b.bottom, p.top, f.top]) }; });
  cas("la liste du chauffage se voit en entier au-dessus du pied", enEntier.ok);
  if (!enEntier.ok) console.log("       " + enEntier.detail);
  await capture("lot2b-chauffage-ordinateur-clair");
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.activeElement.blur());
  if (process.env.CAPTURES) {
    await page.locator("#ch-annee").scrollIntoViewIfNeeded();
    await page.click("#ch-chauffage");
    await page.waitForTimeout(800);
    await capture("lot2-bien-ordinateur-clair");
    await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
    await page.waitForTimeout(600);
    await capture("lot2-bien-ordinateur-sombre");
    await page.evaluate(() => { delete document.documentElement.dataset.mode; });
    await page.keyboard.press("Escape");
  }
  await page.fill("#ch-renovation", "202");
  await page.click("#form-ok");
  cas("une année de 3 chiffres est refusée", /années en 4 chiffres/.test(await page.textContent("#manque")));
  await page.fill("#ch-renovation", "");
  // Zéro n'est pas une surface : refusé avant l'envoi.
  await page.fill("#ch-terrasse", "0");
  await page.click("#form-ok");
  cas("0 m² de terrasse est refusé avant l'envoi", /surfaces en nombres entiers positifs/.test(await page.textContent("#manque")));
  await page.fill("#ch-terrasse", "45");
  // Un m² devenu caché ne bloque rien : « 8O » sous « Oui », puis « Non ».
  await page.fill("#ch-appartementM2", "8O");
  await page.waitForTimeout(1300);
  await page.click('[data-a="f-oui"][data-k="appartement"][data-v="non"]');
  await page.click('[data-a="f-oui"][data-k="ascenseur"][data-v="oui"]');
  // Le brouillon garde le choix d'un oui ou non (il s'écrit une seconde après la dernière saisie).
  await page.waitForTimeout(1300);
  const brouillonOui = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("fsp-brouillon:")).map((k) => JSON.parse(localStorage.getItem(k))).some((b) => b?.val?.appartement === "non" && b?.val?.ascenseur === ""));
  cas("le brouillon garde un oui ou non", brouillonOui);
  await page.click("#form-ok");
  await toast("Enregistré");
  const sans = donnees().annonces.find((a) => a.slug === champel).details;
  cas("vidé, la ligne part ; un second appui retire le oui", !sans.some((d) => d[0] === "Année de rénovation") && !sans.some((d) => d[0] === "Ascenseur") && sans.some((d) => d[0] === "Chauffage"));
  cas("un m² caché sous « Non » ne bloque pas, « Non » s'enregistre", sans.find((d) => d[0] === "Appartement indépendant")?.[1] === "Non");
  // Une annonce masquée passe en privée sans être publique entre les deux.
  const cachee = donnees().annonces.find((a) => !a.prive && a.photos.length && a.slug !== champel && a.localite_slug !== "marbella" && a.localite_slug !== "dubai").slug;
  await ouvrirFiche(cachee);
  await page.click('[data-a="visi"][data-v="masquee"]');
  await page.click('[data-a="masquer-ok"]');
  await toast("masquée");
  const commitsAvant = gh.commits.length;
  await page.click('[data-a="visi"][data-v="privee"]');
  await page.click('[data-a="privee-ok"]');
  await toast("Annonce privée");
  const etapes = gh.commits.slice(commitsAvant).map((c) => c.message);
  cas("masquée vers privée : privée d'abord, publique jamais", etapes.length === 2 && /privé/.test(etapes[0]) && /affichée/.test(etapes[1])
    && donnees().annonces.find((a) => a.slug === cachee)?.prive === true);
  // Une annonce masquée se modifie.
  await page.click('[data-a="visi"][data-v="masquee"]');
  await page.click('[data-a="masquer-ok"]');
  await toast("masquée");
  await page.click('[data-a="modifier"]');
  await page.click('[data-a="partie-form"][data-v="textes"]');
  await page.fill("#ch-titre", "Retouchée pendant qu'elle est masquée");
  await page.click("#form-ok");
  await toast("Enregistré");
  cas("une annonce masquée se modifie", (donnees().masquees || []).some((a) => a.slug === cachee && a.titre === "Retouchée pendant qu'elle est masquée"));
  // Un lieu hors de la liste, hors de Suisse.
  await page.evaluate(() => { A.retour(); A["aller-site"]("geneve"); });
  await page.click('.filtres [data-a="creer"]');
  await page.fill("#ch-commune", "Courmayeur");
  await page.click('#sugg .sugg[data-v="Courmayeur"]');
  await page.fill("#ch-adresse", "Courmayeur, Italie");
  await page.click("#form-ok");
  await page.click("#ch-type-bouton");
  await page.click('.menu-deroulant .sugg[data-valeur="Villa"]');
  await page.fill("#ch-montant", "4200000");
  await page.click("#form-ok");
  await page.fill("#ch-titre", "Chalet face au Mont-Blanc");
  await page.click("#ch-description");
  await page.keyboard.type("Un chalet de caractère.");
  await page.click("#form-ok");
  await page.click('[data-a="creer-ok"]');
  await page.click('[data-a="creer-confirme"]');
  await toast("Annonce créée");
  cas("« Autre lieu » hors de Suisse se crée", donnees().annonces.some((a) => a.localite === "Courmayeur" && a.titre === "Chalet face au Mont-Blanc"));

  // Un refus du serveur à la création reste écrit dans la fenêtre (essai du 18.12.2026 : « Courtier inconnu. » passait
  // en message passager, derrière elle) ; « Créer l’annonce » de nouveau crée l'annonce, une seule fois.
  await page.click('[data-a="retour"]');
  await page.click('.filtres [data-a="creer"]');
  await page.fill("#ch-commune", "Troinex");
  await page.click('#sugg .sugg[data-a="choisir-lieu"]');
  await page.click("#form-ok");
  await page.click("#ch-type-bouton");
  await page.click('.menu-deroulant .sugg[data-valeur="Appartement"]');
  await page.fill("#ch-montant", "1900000");
  await page.click("#form-ok");
  await page.fill("#ch-titre", "Appartement refusé une fois");
  await page.click("#ch-description");
  await page.keyboard.type("Un paragraphe.");
  await page.click("#form-ok");
  await page.click('[data-a="creer-ok"]');
  const refuserCreation = (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ erreur: "Courtier inconnu." }) })
    : route.continue();
  await page.route("**/api/gestion/annonces", refuserCreation);
  await page.click('[data-a="creer-confirme"]');
  await page.locator("#voile #manque", { hasText: "Courtier inconnu." }).waitFor({ timeout: 8000 }).catch(() => {});
  cas("création refusée : le refus est écrit dans la fenêtre, qui reste ouverte",
    (await page.textContent("#voile #manque").catch(() => "")) === "Courtier inconnu." && await page.evaluate(() => !document.querySelector("#voile").hidden));
  await page.unroute("**/api/gestion/annonces", refuserCreation);
  await page.click('[data-a="creer-confirme"]');
  await toast("Annonce créée");
  cas("…de nouveau « Créer l’annonce » : créée une seule fois",
    [...donnees().annonces, ...(donnees().masquees || [])].filter((a) => a.titre === "Appartement refusé une fois").length === 1);

  // Des photos refusées après la création : l'annonce reste, ouverte, et ne se crée pas deux fois.
  await page.click('[data-a="retour"]');
  await page.click('.filtres [data-a="creer"]');
  await page.fill("#ch-commune", "Troinex");
  await page.click('#sugg .sugg[data-a="choisir-lieu"]');
  await page.click("#form-ok");
  await page.click("#ch-type-bouton");
  await page.click('.menu-deroulant .sugg[data-valeur="Appartement"]');
  await page.fill("#ch-montant", "2100000");
  await page.click("#form-ok");
  await page.fill("#ch-titre", "Appartement aux photos refusées");
  await page.click("#ch-description");
  await page.keyboard.type("Un paragraphe.");
  await page.click("#form-ok");
  await page.setInputFiles("#fichier-photos", { name: "faux.jpg", mimeType: "image/jpeg", buffer: Buffer.from("pas une photo") });
  await page.click('[data-a="creer-ok"]');
  await page.click('[data-a="creer-confirme"]');
  await toast("photos ne sont pas parties");
  const refusees = [...donnees().annonces, ...(donnees().masquees || [])].filter((a) => a.titre === "Appartement aux photos refusées");
  cas("photos refusées : l'annonce existe une seule fois, sa fiche est ouverte", refusees.length === 1 && (await page.textContent(".f-titre")) === "Appartement aux photos refusées"
    && await page.evaluate(() => document.querySelector("#voile").hidden));
  // Une légende écrite puis « Terminé » : la fenêtre reste fermée quand la légende arrive.
  await ouvrirFiche(slug);
  await page.click('.f-photo [data-a="photos"]');
  await page.fill("#leg-0", "La façade au soleil couchant");
  await page.click('#voile [data-a="fermer"]');
  await toast("Légende enregistrée");
  cas("légende : enregistrée, et la fenêtre reste fermée", await page.evaluate(() => document.querySelector("#voile").hidden)
    && [...donnees().annonces, ...(donnees().masquees || [])].find((a) => a.slug === slug).photos[0][1] === "La façade au soleil couchant");
  // La légende anglaise, à côté de la française : envoyée telle quelle (legendesEn).
  await page.click('.f-photo [data-a="photos"]');
  cas("chaque photo a sa légende anglaise à côté de la française", await page.locator("#leg-en-0").count() === 1
    && await page.getAttribute("#leg-en-0", "lang") === "en");
  const corpsLeg = [];
  const surLeg = (r) => { if (r.method() === "PUT" && r.url().endsWith("/legendes")) corpsLeg.push(r.postDataJSON()); };
  page.on("request", surLeg);
  await page.fill("#leg-en-0", "The façade at sunset");
  await page.click('#voile [data-a="fermer"]');
  await toast("Légende enregistrée");
  page.off("request", surLeg);
  cas("la légende anglaise part seule, dans legendesEn", !!corpsLeg.at(-1)?.legendesEn && Object.values(corpsLeg.at(-1).legendesEn)[0] === "The façade at sunset" && !corpsLeg.at(-1).legendes);

  console.log("Les contacts");
  await page.evaluate(() => A.aller("recherches"));
  await page.click('[data-a="recherche-form"]');
  cas("la fiche d'un nouveau contact montre l'essentiel, le reste replié",
    await page.locator("#r-prenom").isVisible() && await page.locator("#r-relance").isVisible() && !(await page.locator("#r-quartiers").isVisible()));
  await page.click('[data-a="r-plus"]');
  cas("« Plus de critères » montre les autres colonnes", await page.locator("#r-quartiers").isVisible() && !(await page.locator("#r-travaux").isVisible()));
  await page.click('[data-k="reno"][data-v="oui"]');
  cas("prêt à rénover : ses deux budgets apparaissent", await page.locator("#r-travaux").isVisible());
  // « Où » propose les communes (Greg, 21.12.2026) : flèches, Entrée, une puce par commune, retirée une à une.
  await page.click("#r-communes");
  cas("au focus, « Où » propose les communes les plus demandées", (await page.locator("#r-communes-liste .sugg span:first-child").allTextContents()).includes("Cologny"));
  await page.keyboard.type("vand");
  await page.keyboard.press("Enter");
  await page.keyboard.type("conch");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  const pucesLues = (await page.locator("#r-communes").evaluate((e) => [...e.parentElement.querySelectorAll(".puce-choix > span")].map((x) => x.textContent))).join("|");
  cas("Entrée et les flèches font une puce par commune", pucesLues === "Vandœuvres|Conches");
  if (pucesLues !== "Vandœuvres|Conches") console.log("       puces : " + pucesLues);
  // Deux lieux tiennent sur une ligne ; la croix d'une puce porte seule son cadre, écarté du nom (relecture du 21.12.2026).
  const hautOu = await page.evaluate(() => document.querySelector(".propose-puces").getBoundingClientRect().height);
  cas("deux lieux tiennent sur une ligne de « Où »", hautOu <= 46);
  if (hautOu > 46) console.log("       hauteur : " + hautOu);
  await page.keyboard.press("Shift+Tab");
  const cadres = await page.evaluate(() => { const x = document.activeElement, t = x.parentElement.querySelector("span").getBoundingClientRect(), r = x.getBoundingClientRect();
    return { champ: getComputedStyle(document.querySelector(".propose-puces")).outlineStyle, croix: x.dataset.n, ecart: Math.round(r.left - t.right), anneau: getComputedStyle(x).outlineStyle }; });
  cas("focus sur la croix : un seul cadre, écarté du nom", cadres.champ === "none" && cadres.croix === "Conches" && cadres.anneau !== "none" && cadres.ecart >= 4);
  if (!(cadres.champ === "none" && cadres.ecart >= 4)) console.log("       " + JSON.stringify(cadres));
  if (process.env.CAPTURES) {
    await page.waitForTimeout(400);
    await capture("lot2b-ou-croix-ordinateur-clair");
    await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
    await page.waitForTimeout(600);
    await capture("lot2b-ou-croix-ordinateur-sombre");
    await page.evaluate(() => { delete document.documentElement.dataset.mode; });
  }
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  cas("Échap ferme la liste des communes, pas la fenêtre", await page.locator("#r-communes-liste").isHidden() && await page.locator("#r-nom").isVisible());
  await page.click('[data-a="propose-retirer"][data-n="Conches"]');
  await page.keyboard.press("Backspace");
  cas("une puce se retire, puis l'autre au retour arrière", await page.locator(".propose-puces .puce-choix").count() === 0);
  // « Corsier » des lieux fréquents est « Corsier (GE) » de la liste officielle : une ligne, avec sa région.
  const lignesOu = () => page.locator("#r-communes-liste .sugg").evaluateAll((l) => l.map((x) => [...x.querySelectorAll("span")].map((s) => s.textContent).join("|")));
  await page.keyboard.type("cors");
  const cors = await lignesOu();
  cas("« Corsier » une seule fois, écrit comme sur le site, avec sa région", cors.filter((t) => /^Corsier( \(GE\))?\|/.test(t)).length === 1 && cors.includes("Corsier|Genève"));
  if (!cors.includes("Corsier|Genève")) console.log("       " + cors.join(" ; "));
  await page.fill("#r-communes", "co");
  const co = await lignesOu();
  cas("aucun lieu deux fois dans la liste « co »", new Set(co.map((t) => t.split("|")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe").replace(/ \(.*\)$/, "").toLowerCase())).size === co.length);
  await page.waitForTimeout(400);
  await capture("lot2b-liste-co-ordinateur-clair");
  await page.fill("#r-communes", "");
  // Les listes suivent le site de la recherche, donné par sa devise : Genève n'a pas de quartiers, Marbella en a.
  await page.click("#r-quartiers");
  await page.keyboard.type("ch");
  cas("une recherche en francs : « Quartiers » sans liste, la saisie reste libre", await page.locator("#r-quartiers-liste").isHidden());
  await page.fill("#r-quartiers", "");
  await page.click('[data-a="r-choix"][data-k="devise"][data-v="EUR"]');
  await page.click("#r-quartiers");
  const quartiersEur = await page.locator("#r-quartiers-liste .sugg span:first-child").allTextContents();
  await page.click("#r-communes");
  const ouEur = await page.locator("#r-communes-liste .sugg span:first-child").allTextContents();
  cas("une recherche en euros : les quartiers et les lieux de Marbella", quartiersEur.includes("Puerto Banús") && ouEur[0] === "Nueva Andalucía");
  await page.click('[data-a="r-choix"][data-k="devise"][data-v="CHF"]');
  await page.click("#r-communes");
  cas("revenue au franc, « Où » propose Genève", (await page.locator("#r-communes-liste .sugg span:first-child").allTextContents())[0] === "Genève");
  await page.keyboard.type("Colog");
  if (process.env.CAPTURES) {
    await page.fill("#r-communes", "Vand");
    await page.waitForTimeout(500);
    await capture("lot2-ou-ordinateur-clair");
    await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
    await page.waitForTimeout(600);
    await capture("lot2-ou-ordinateur-sombre");
    await page.evaluate(() => { delete document.documentElement.dataset.mode; });
    await page.fill("#r-communes", "Colog");
  }
  await page.keyboard.press("Enter");
  await page.keyboard.type("Hameau inconnu,");
  cas("une commune hors liste reste possible", (await page.locator(".propose-puces .puce-choix > span").allTextContents()).join("|") === "Cologny|Hameau inconnu");
  await page.click('[data-a="propose-retirer"][data-n="Hameau inconnu"]');
  await page.keyboard.press("Tab");
  await page.fill("#r-prenom", "Jeanne"); await page.fill("#r-nom", "Martin"); await page.fill("#r-max", "9000000");
  await page.check('#voile [data-k="types"][data-v="villa"]');
  await page.click('[data-a="recherche-ok"]');
  await page.locator(".cp-crit").waitFor();
  cas("ouvert, le contact a sa page repensée (Julien, 19.12.2026) : lui seul, sa recherche un critère par ligne, Modifier en haut, Supprimer en bas",
    (await page.textContent("h1.titre-page")).trim() === "Jeanne Martin" && await page.locator(".contact").count() === 0
    && (await page.locator(".cp-crit li").allTextContents()).join("|") === "Villa, achat|Cologny|jusqu’à 9 M CHF|Rénovation : oui"
    && await page.locator('.cp-actions [data-a="recherche-form"]').count() === 1 && await page.locator('.cp-supprimer[data-a="recherche-suppr"]').count() === 1
    && await page.locator(".cp-cols .cp-notes #nf-panneau").count() === 1);
  cas("sans téléphone ni e-mail, ni Appeler ni WhatsApp, et aucune ligne vide", await page.locator('.cp-actions a').count() === 0 && await page.locator(".cp-ronds").count() === 0 && await page.locator(".cp-joindre").count() === 0
    && await page.evaluate(() => document.querySelector(".cp-cols").getBoundingClientRect().top - document.querySelector(".cp-tete").getBoundingClientRect().bottom >= 16));
  await page.click('[data-a="c-retour"]');
  await page.locator(".contact").first().waitFor();
  cas("« ← Contacts » ramène à la liste : son nom et une phrase courte", /Jeanne Martin/.test(await page.textContent(".contact .rech-nom")) && /Villa à Cologny, 9 M CHF/.test(await page.textContent(".contact .rech-tete .sous")));
  await page.fill("#contacts-q", "zzz");
  cas("la recherche filtre la liste et cache les filtres", /Aucun contact ne correspond/.test(await page.textContent("#contacts-liste")) && await page.locator(".contacts-filtres").isHidden());
  await page.fill("#contacts-q", "");

  console.log("La page client repensée (19.12.2026)");
  {
    const id = await page.evaluate(async () => {
      const appel = (m, ch, corps) => fetch("/api/gestion" + ch, { method: m, credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) }).then((r) => r.json());
      const rep = await appel("POST", "/clients/recherches", { client: { prenom: "Claire", nom: "Essai", telephone: "+41794120833", email: "claire@exemple.ch", direct: false, apporteur: "Agence du Léman" },
        criteres: { transaction: "vente", types: ["villa"], communes: ["Cologny"], budgetMax: 9500000, chambres: 5, sdb: 1, indispensables: ["vue lac"] }, suivi: { statut: "active", relance: jourGeneve(2) } });
      const rid = rep.recherche.id;
      const env = await appel("POST", `/clients/recherches/${rid}/envois`, { slug: BIENS[0].slug, retour: "Trop proche de la route" });
      RECHERCHES.push(rechercheDepuis(env.recherche || rep.recherche));
      if (env.recherche) RECHERCHES[RECHERCHES.length - 1] = rechercheDepuis(env.recherche);
      S.contacts.filtre = "relancer"; rendre();
      return rid;
    });
    const ligne = page.locator(".contact", { hasText: "Claire Essai" });
    await ligne.waitFor();
    const nbListe = (await ligne.locator(".cp-nb").textContent()).trim();
    cas("liste : le nombre de biens et la relance due en orange sur la ligne", /^\d+ biens?$/.test(nbListe)
      && await ligne.locator(".puce-relance svg").count() === 1);
    cas("liste : pas de « Trier » sur ordinateur, le menu « Les plus récents » seul", !(await page.locator(".contacts-trier").isVisible()) && await page.locator(".contacts-barre .deroulant").isVisible());
    await page.evaluate((id) => A["c-ouvrir"](id), id);
    await page.locator(".cp-joindre").waitFor();
    cas("client : Appeler, Écrire sur WhatsApp (le logo plein) et Modifier à droite du nom", await page.getAttribute('.cp-actions a:has-text("Appeler")', "href") === "tel:+41794120833"
      && await page.getAttribute('.cp-actions a:has-text("Écrire sur WhatsApp")', "href") === "https://wa.me/41794120833"
      && await page.getAttribute('.cp-actions a:has-text("Écrire sur WhatsApp") svg', "fill") === "currentColor"
      && (await page.textContent(".cp-actions .btn:last-child")).trim() === "Modifier");
    const joindre = (await page.textContent(".cp-joindre")).replace(/\u00a0/g, " ");
    cas("client : téléphone, e-mail, « Envoyé par » et la relance due en orange sous le nom", /\+41 79 412 08 33/.test(joindre) && /claire@exemple\.ch/.test(joindre)
      && /Envoyé par Agence du Léman/.test(joindre) && /Relance le /.test(joindre) && await page.locator(".cp-joindre .cp-relancer").count() === 1
      && await page.getAttribute('.cp-joindre a[href^="mailto:"]', "href") === "mailto:claire@exemple.ch");
    cas("client : sa recherche, un critère par ligne avec son icône", (await page.locator(".cp-crit li").allTextContents()).join("|").replace(/\u00a0/g, " ") === "Villa, achat|Cologny|jusqu’à 9,5 M CHF|5 chambres|1 salle de bains|Indispensable : vue lac"
      && await page.locator(".cp-crit li svg").count() === 6);
    const bien = page.locator(".cp-biens .cp-bien").first();
    cas("client : le bien envoyé en tête, sa photo, « Envoyé le » et le retour du client ; autant de biens que sur la ligne", nbListe.startsWith((await page.locator(".cp-biens .cp-bien").count()) + " ")
      && /Envoyé le /.test(await bien.textContent()) && (await bien.locator("q").textContent()) === "Trop proche de la route" && await bien.locator(".liste-photo").count() === 1);
    cas("client : les notes à droite, Supprimer en petit lien tout en bas, ni « · » ni tiret long", await page.evaluate(() => {
      const n = document.querySelector(".cp-notes").getBoundingClientRect(), r = document.querySelector(".cp-recherche").getBoundingClientRect(), s = document.querySelector(".cp-supprimer");
      return n.left > r.right && s === document.querySelector(".cp-cols").lastElementChild && !/[·—]/.test(document.querySelector("#vue").textContent);
    }));
    cas("client : un numéro national reste tel quel, sans WhatsApp ; « (0) » après l'indicatif tombe", await page.evaluate((x) => {
      const r = RECHERCHES.find((y) => y.id === x), d = document.createElement("div"), avec = (t) => (d.innerHTML = contactOuvert({ ...r, brut: { ...r.brut, client: { ...r.brut.client, telephone: t } } }), d);
      const nat = avec("079 412 08 33"), a = nat.querySelector(".cp-actions a").getAttribute("href"), n = nat.querySelector(".cp-lien .num").textContent, waNat = nat.querySelectorAll('a[href^="https://wa.me"]').length;
      const intl = avec("+41 (0)79 412 08 33");
      return a === "tel:0794120833" && n === "079 412 08 33" && waNat === 0 && intl.querySelector(".cp-lien .num").textContent === "+41 79 412 08 33"
        && intl.querySelector('a[href^="https://wa.me"]').getAttribute("href") === "https://wa.me/41794120833";
    }, id));
    await page.click('[data-a="c-retour"]');
    // Claire Essai, à relancer, ferait passer la liste sur « À relancer » : elle s'en va.
    await page.evaluate((x) => fetch("/api/gestion/clients/recherches/" + x, { method: "DELETE", credentials: "same-origin" }).then(() => { RECHERCHES.splice(RECHERCHES.findIndex((r) => r.id === x), 1); S.contacts.filtre = ""; rendre(); }), id);
  }

  console.log("Brouillons, tri, délai flexible, piscine (09.12.2026)");
  await page.click('[data-a="recherche-form"]');
  await page.fill("#r-nom", "Zurcher"); await page.fill("#r-prenom", "Zoé");
  await page.check('#voile [data-k="types"][data-v="chalet"]');
  await page.mouse.click(5, 5);
  await page.locator("#voile").waitFor({ state: "hidden" });
  await page.click('[data-a="recherche-form"]');
  cas("fermée d'un clic à côté, la fiche rouvre avec sa saisie", (await page.inputValue("#r-nom")) === "Zurcher" && (await page.inputValue("#r-prenom")) === "Zoé"
    && await page.evaluate(() => [...document.querySelectorAll('#voile [data-k="types"]:checked')].map((c) => c.dataset.v).join()) === "chalet");
  cas("le brouillon est dans ce navigateur seulement, rien au serveur", await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))
    && !(await page.evaluate(() => RECHERCHES.some((r) => r.nom === "Zoé Zurcher"))));
  await page.click('#voile [data-a="annuler-fen"]');
  await page.click('[data-a="recherche-form"]');
  cas("« Annuler » efface le brouillon", (await page.inputValue("#r-nom")) === "");
  await page.fill("#r-nom", "Zurcher"); await page.fill("#r-prenom", "Zoé");
  await page.click('[data-a="r-plus"]');
  cas("sans délai flexible, pas de date limite", !(await page.locator("#r-delai-avant").isVisible()));
  await page.click('[data-k="delai"][data-v="flexible"]');
  cas("« Flexible » montre la date limite", await page.locator("#r-delai-avant").isVisible() && (await page.getAttribute("#r-delai-avant", "type")) === "date");
  await page.fill("#r-delai-avant", "2027-06-01");
  await page.click('[data-k="piscine"][data-v="piscinable"]');
  // Les chambres en fourchette (Greg, 21.12.2026 : « 5/6 »).
  await page.fill("#r-ch", "6/5");
  await page.click('[data-a="recherche-ok"]');
  await page.locator(".cp-crit").waitFor();
  const zoeCh = await page.evaluate(() => RECHERCHES.find((r) => r.nom === "Zoé Zurcher"));
  cas("« 6/5 » chambres : de 5 à 6, enregistré", zoeCh.chambres === 5 && zoeCh.chambresMax === 6 && /5 à 6 chambres/.test(await page.textContent(".cp-crit")));
  cas("enregistré, le brouillon s'efface", !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))));
  const tout = await page.textContent(".cp-crit");
  cas("la fiche montre « Délai flexible, avant le 1er juin 2027 » et la piscine", /Délai flexible, avant le 1er\u00a0juin\u00a02027/.test(tout) && /Piscinable/.test(tout));
  await page.click('.cp-actions [data-a="recherche-form"]');
  cas("rouverte, la fourchette se relit « 5 à 6 »", (await page.inputValue("#r-ch")) === "5 à 6");
  if (!(await page.locator("#r-ch").isVisible())) await page.click('[data-a="r-plus"]');
  await page.fill("#r-ch", "cinq");
  await page.click('[data-a="recherche-ok"]');
  await toast("Chambres");
  await page.fill("#r-ch", "5-6");
  await page.click('[data-a="recherche-ok"]');
  await page.locator(".cp-crit").waitFor();
  await page.click('[data-a="c-retour"]');
  await page.locator(".contact").first().waitFor();
  cas("les contacts : le dernier ajouté d'abord", (await page.inputValue("#contacts-tri")) === "recent" && /Zoé Zurcher/.test(await page.textContent(".contact .rech-nom")));
  const trier = async (v) => { await page.click(".contacts-barre .deroulant"); await page.click(`.menu-deroulant .sugg[data-valeur="${v}"]`); };
  await trier("alpha");
  cas("« Ordre alphabétique » : par nom seul", /Jeanne Martin/.test(await page.textContent(".contact .rech-nom")));
  await trier("recent");
  cas("« À relancer » garde la relance la plus proche d'abord, quel que soit le tri", await page.evaluate(() => {
    const garde = [...RECHERCHES], f = S.contacts.filtre, j = jourGeneve(0);
    RECHERCHES.splice(0, RECHERCHES.length, { id: "a", nom: "Albert", cree: "2026-12-09", relance: j, statut: "active", lieux: [], envois: [] },
      { id: "b", nom: "Bruno", cree: "2026-12-01", relance: jourGeneve(-2), statut: "active", lieux: [], envois: [] });
    S.contacts.filtre = "relancer";
    const ordre = ["recent", "alpha"].map((t) => { S.contacts.tri = t; return contactsVisibles().map((r) => r.nom).join(); });
    RECHERCHES.splice(0, RECHERCHES.length, ...garde); S.contacts.filtre = f; S.contacts.tri = "recent";
    return ordre.every((o) => o === "Bruno,Albert");
  }));
  // Le nombre du menu Match : les biens encore à traiter, comme la liste, vus ou non (Julien, 18.12.2026 : 1 dans le
  // menu pour 13 biens dans la liste). Un bien cherché par deux clients compte une fois ; un bien validé ne compte plus.
  cas("Match : le menu compte les biens à traiter, comme la liste", await page.evaluate(() => {
    const garde = [...RECHERCHES], gardeM = [...MATCH], [b1, b2, b3] = BIENS.map((b) => b.slug);
    RECHERCHES.splice(0, RECHERCHES.length, { id: "a", nom: "Albert", cree: "2026-12-09", statut: "active", lieux: [], envois: [] },
      { id: "b", nom: "Bruno", cree: "2026-12-01", statut: "active", lieux: [], envois: [{ id: 1, slug: b3, envoye: "2026-12-10" }] });
    MATCH.splice(0, MATCH.length, { recherche: "a", slug: b1, vue: "2026-12-11" }, { recherche: "b", slug: b1, vue: null },
      { recherche: "a", slug: b2, vue: "2026-12-11" }, { recherche: "b", slug: b3, vue: null });
    rendreNav();
    const menu = document.querySelector('#nav [data-v="match"] .m-compte')?.textContent, liste = biensMatch().aFaire.length;
    RECHERCHES.splice(0, RECHERCHES.length, ...garde); MATCH.splice(0, MATCH.length, ...gardeM); rendreNav();
    return menu === "2" && liste === 2;
  }));

  // Chaque retour ramène d'où l'on vient (Greg, 18.12.2026) : Match, le contact ouvert depuis Match, la fiche ouverte
  // depuis ce contact ou depuis Match ; depuis le portefeuille, rien ne change.
  {
    const jeanne = await page.evaluate(() => RECHERCHES.find((r) => r.nom === "Jeanne Martin").id), slug = await page.evaluate(() => BIENS[0].slug);
    const retourTexte = () => page.textContent("#vue .retour");
    await page.evaluate((id) => { A.aller("match"); A["voir-recherche"](id); }, jeanne);
    cas("retour : le contact ouvert depuis Match dit « ← Match »", (await retourTexte()) === "← Match");
    await page.evaluate((x) => A.ouvrir(x), slug);
    cas("retour : la fiche ouverte depuis le contact dit son nom", (await retourTexte()) === "← Jeanne Martin");
    await page.click('[data-a="retour"]');
    cas("retour : la fiche ramène au contact, qui ramène toujours à Match", await page.evaluate((id) => S.vue === "recherches" && S.ouverte === id, jeanne) && (await retourTexte()) === "← Match");
    await page.click('[data-a="c-retour"]');
    cas("retour : le contact ramène à Match", await page.evaluate(() => S.vue === "match"));
    await page.evaluate((x) => A.ouvrir(x), slug);
    cas("retour : la fiche ouverte depuis Match dit « ← Match »", (await retourTexte()) === "← Match");
    await page.click('[data-a="retour"]');
    cas("retour : la fiche ramène à Match", await page.evaluate(() => S.vue === "match"));
    await page.evaluate((x) => { A["aller-site"]("geneve"); A.ouvrir(x); }, slug);
    cas("retour : depuis le portefeuille, rien ne change", (await retourTexte()) === "← Genève");
    await page.click('[data-a="retour"]');
    cas("retour : la fiche ramène au portefeuille", await page.evaluate(() => S.vue === "portefeuille"));
    await page.evaluate(() => { S.ouverte = null; A.aller("recherches"); });
  }

  // Un onglet ou « Plus de critères » n'est pas une saisie : aucun brouillon.
  await page.click('[data-a="recherche-form"]');
  await page.click('[data-a="r-plus"]');
  await page.mouse.click(5, 5);
  await page.locator("#voile").waitFor({ state: "hidden" });
  cas("« Plus de critères » seul n'écrit aucun brouillon", !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))));
  // Une modification faite ailleurs entre-temps gagne : seul le champ resté intact revient.
  const zoe = await page.evaluate(() => RECHERCHES.find((r) => r.nom === "Zoé Zurcher").id);
  await page.evaluate((id) => A["recherche-form"](id), zoe);
  await page.fill("#r-tel", "+41 79 111 22 33");
  await page.click('[data-a="r-plus"]');
  await page.fill("#r-email", "brouillon@exemple.ch");
  await page.mouse.click(5, 5);
  await page.locator("#voile").waitFor({ state: "hidden" });
  await page.evaluate(async (id) => { const r = await API.enregistrerRecherche(id, { client: { email: "ailleurs@exemple.ch" } }); RECHERCHES[RECHERCHES.findIndex((x) => x.id === id)] = rechercheDepuis(r.recherche || r); }, zoe);
  await page.evaluate((id) => A["recherche-form"](id), zoe);
  cas("à la reprise, l'e-mail changé ailleurs gagne, le téléphone revient", (await page.inputValue("#r-email")) === "ailleurs@exemple.ch" && (await page.inputValue("#r-tel")) === "+41 79 111 22 33");
  await page.click('#voile [data-a="annuler-fen"]');
  // Un brouillon d'une ancienne version (clés inconnues, formes fausses) ne casse pas la nouvelle annonce.
  await page.evaluate(() => localStorage.setItem(`fsp-brouillon:${MOI.courtier}:annonce:nouvelle`, JSON.stringify({ t: Date.now(),
    base: { inconnu: null, blocs: [{ t: "p", v: "" }], titre: "" }, val: { inconnu: 1, blocs: "texte", titre: "Titre repris" } })));
  await page.evaluate(() => A.creer());
  cas("un vieux brouillon : seules les clés connues et bien formées reviennent", await page.evaluate(() => S.form.titre === "Titre repris" && Array.isArray(S.form.blocs) && !("inconnu" in S.form)));
  await page.evaluate(() => { BROUILLON.abandonner(); fermer(); });
  // Plus de 24 heures ou d'un autre compte : effacé au chargement.
  await page.evaluate(() => { localStorage.setItem(`fsp-brouillon:${MOI.courtier}:contact:vieux`, JSON.stringify({ t: Date.now() - 25 * 3600e3, base: {}, val: { a: 1 } }));
    localStorage.setItem("fsp-brouillon:autre-courtier:contact:x", JSON.stringify({ t: Date.now(), base: {}, val: { a: 1 } })); });
  await page.reload(); await pret();
  await page.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")), null, { timeout: 5000 }).catch(() => {});
  cas("au chargement, les brouillons de plus de 24 heures et d'un autre compte s'effacent", !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))));
  // Les notes d'une fiche (client ou partenaire) : on tape, on quitte le champ, on recharge, la note est là.
  async function notesFiche(carnet, id, rouvrir, serveur) {
    const nom = carnet === "contact" ? "client" : "partenaire";
    const t = page.locator("#vue #notes-fiche");
    cas(`${nom} : Notes dans la fiche, même vide, juste sous le nom`, await t.isVisible() && (await t.getAttribute("placeholder")) === "Ajouter une note"
      && (await page.textContent(".fiche-notes label")).trim() === "Notes"
      && await page.evaluate(() => { const n = document.querySelector(".fiche-notes"); const f = document.querySelector("#vue .cp-recherche"); return !f || (n.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING) > 0; }));
    await page.locator("#toast").waitFor({ state: "hidden", timeout: 8000 });
    await t.click(); await t.fill("De la part de Maître Rochat\nRappeler lundi");
    await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.querySelector("#notes-etat")?.textContent === "Enregistré");
    cas(`${nom} : à la sortie du champ, enregistrée, « Enregistré » près du libellé, sans toast`, (await serveur()) === "De la part de Maître Rochat\nRappeler lundi"
      && !(await page.locator("#toast").isVisible().catch(() => false)));
    await page.waitForFunction(() => !document.querySelector("#notes-etat")?.textContent, null, { timeout: 4000 });
    cas(`${nom} : « Enregistré » s'efface`, true);
    await page.reload(); await page.waitForSelector("#nav");
    await rouvrir();
    await t.waitFor();
    cas(`${nom} : après un rechargement, la note est là, sur plusieurs lignes`, (await t.inputValue()) === "De la part de Maître Rochat\nRappeler lundi"
      && (await t.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)));
    // Une pause de frappe suffit.
    await t.click(); await t.evaluate((e) => e.setSelectionRange(e.value.length, e.value.length)); await page.keyboard.type(" matin");
    await page.waitForFunction(() => document.querySelector("#notes-etat")?.textContent === "Enregistré", null, { timeout: 5000 });
    cas(`${nom} : après une pause de frappe, enregistrée sans quitter le champ`, (await serveur()).endsWith("lundi matin"));
    // Un échec du serveur garde le texte, et le brouillon le protège.
    await page.route("**/api/gestion/**", (r) => (r.request().method() === "PUT" ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Le serveur ne répond pas." }) }) : r.continue()));
    await t.fill("Note qui échoue");
    await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Le serveur ne répond pas"));
    const garde = await page.evaluate((cle) => Object.entries(localStorage).some(([k, v]) => k.endsWith(":" + cle) && v.includes("Note qui échoue")), carnet + ":" + id);
    cas(`${nom} : un échec du serveur montre l'erreur et garde le texte (et son brouillon)`, (await t.inputValue()) === "Note qui échoue" && !(await page.textContent("#notes-etat")) && garde);
    await page.unroute("**/api/gestion/**");
    await page.reload(); await page.waitForSelector("#nav");
    await rouvrir();
    await t.waitFor();
    cas(`${nom} : rechargée après l'échec, la note tapée revient du brouillon`, (await t.inputValue()) === "Note qui échoue");
    await t.fill("De la part de Maître Rochat\nRappeler lundi"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.querySelector("#notes-etat")?.textContent === "Enregistré");
  }

  console.log("Les notes des clients : le panneau Notes de la fiche (étape 2)");
  await page.evaluate(() => A.aller("recherches"));
  await page.click('.contacts-tete [data-a="recherche-form"]');
  cas("le formulaire n'a plus de champ Notes", (await page.locator("#r-notes").count()) === 0);
  await page.fill("#r-prenom", "Inès"); await page.fill("#r-nom", "Morel");
  const corpsForm = page.waitForRequest((r) => r.url().includes("/api/gestion/clients") && r.method() === "POST");
  await page.click('[data-a="recherche-ok"]');
  cas("le formulaire n'envoie plus « notes »", !("notes" in ((await corpsForm).postDataJSON() || {})));
  await page.locator(".titre-contact").waitFor();
  const morel = await page.evaluate(() => RECHERCHES.find((r) => r.nom === "Inès Morel"));
  const notesDuClient = async (id) => (await page.evaluate((c) => fetch("/api/gestion/notes?client=" + encodeURIComponent(c)).then((r) => r.json()), id)).notes;
  const compose = page.locator("#vue #nf-texte.nf-compose");
  await compose.waitFor();
  await page.waitForTimeout(600);
  cas("client sans note : pas de 0 près de « Notes », comme les autres panneaux", await page.evaluate(() => { const n = document.querySelector("#nf-panneau .nf-nb"); return !!n && (n.hidden || n.textContent === "") && !/\d/.test(document.querySelector("#nf-panneau label").textContent); }));
  cas("client : « Notes » sous le nom, le champ « Ajouter une note » relié à son libellé, après sa recherche", (await compose.getAttribute("placeholder")) === "Ajouter une note"
    && (await page.textContent("#nf-panneau label[for=nf-texte]")).trim().startsWith("Notes")
    && await page.evaluate(() => { const n = document.querySelector("#nf-panneau"); const t = document.querySelector("#vue .titre-contact"); const f = document.querySelector("#vue .cp-recherche");
      // Sans critère, pas de bloc « Sa recherche » (lot 5) : les notes suivent alors le nom.
      return (t.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) > 0 && (!f || (f.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) > 0); }));
  cas("client : plus d'ancien champ de notes dans la fiche", (await page.locator("#vue #notes-fiche").count()) === 0);
  await compose.click(); await page.keyboard.type("De la part de Maître Rochat");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#nf-etat")?.textContent === "Enregistré");
  let surServeur = await notesDuClient(morel.id);
  cas("client : Entrée crée une note liée au client, « Enregistré » passe, le champ se vide", surServeur.length === 1 && surServeur[0].texte === "De la part de Maître Rochat"
    && surServeur[0].liens.some((l) => l.genre === "client" && l.cible === morel.id) && (await compose.inputValue()) === "");
  cas("client : la carte de la note, « À l’instant »", (await page.textContent("#nf-cartes .nf-carte")).includes("De la part de Maître Rochat")
    && (await page.textContent("#nf-cartes .nf-date")) === "À l’instant" && (await page.getAttribute("#nf-cartes .nf-carte", "aria-label")) === "Ouvrir De la part de Maître Rochat");
  await compose.click(); await page.keyboard.type("Rappeler lundi");
  await page.keyboard.press("Tab");
  await page.waitForFunction((id) => fetch("/api/gestion/notes?client=" + id).then((r) => r.json()).then((j) => j.notes.length === 2), morel.id, { timeout: 5000 }).catch(() => {});
  surServeur = await notesDuClient(morel.id);
  await page.waitForFunction(() => document.querySelector("#nf-panneau .nf-nb")?.textContent === "2", null, { timeout: 5000 }).catch(() => {});
  cas("client : quitter le champ crée aussi la note", surServeur.length === 2);
  cas("client : 2 notes, toutes visibles : pas de lien vers Notes, le nombre près du titre", (await page.locator("#nf-panneau .nf-voir").count()) === 0
    && (await page.textContent("#nf-panneau .nf-nb")) === "2");
  // Un échec du serveur : le message, et le texte revient dans le champ.
  await page.route("**/api/gestion/notes", (r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Le serveur ne répond pas." }) }) : r.continue()));
  await compose.click(); await page.keyboard.type("Note qui échoue"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Le serveur ne répond pas"));
  await page.waitForFunction(() => document.querySelector("#nf-texte")?.value === "Note qui échoue", null, { timeout: 3000 }).catch(() => {});
  cas("client : un échec du serveur montre l'erreur, le texte revient", (await compose.inputValue()) === "Note qui échoue" && (await notesDuClient(morel.id)).length === 2);
  await page.unroute("**/api/gestion/notes");
  await compose.fill("");
  // Deux notes à la suite, la première encore en route (V2.23.2) : Entrée marche pour la seconde aussi.
  const deuxNotes = async (suite) => {
    let lacher;
    const retenue = new Promise((ok) => { lacher = ok; });
    await page.route("**/api/gestion/notes", async (r) => { if (r.request().method() === "POST") await retenue; await suite(r); });
    await compose.click();
    for (const t of ["Première à la suite", "Seconde à la suite"]) { await page.keyboard.type(t); await page.keyboard.press("Enter"); }
    const vide = (await compose.inputValue()) === "";
    lacher();
    return vide;
  };
  const parties = async () => (await notesDuClient(morel.id)).filter((n) => /à la suite$/.test(n.texte)).map((n) => n.texte).sort().join();
  await deuxNotes((r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Le serveur ne répond pas." }) }) : r.continue()));
  cas("client : deux notes à la suite que le serveur refuse : les deux textes reviennent dans le champ", await page.waitForFunction(() => document.querySelector("#nf-texte")?.value === "Première à la suite\nSeconde à la suite", null, { timeout: 4000 }).then(() => true, () => false)
    && await parties() === "", await compose.inputValue());
  await page.unroute("**/api/gestion/notes");
  await compose.fill("");
  const videEnRoute = await deuxNotes((r) => r.continue());
  await page.waitForFunction((id) => fetch("/api/gestion/notes?client=" + id).then((r) => r.json()).then((j) => j.notes.length === 4), morel.id, { timeout: 4000 }).catch(() => {});
  cas("client : Entrée marche pendant que la note d'avant s'enregistre : le champ se vide, les deux notes arrivent", videEnRoute && await parties() === "Première à la suite,Seconde à la suite", await parties());
  await page.unroute("**/api/gestion/notes");
  await compose.fill("");
  // Le brouillon de la saisie (relecture du 14.12.2026) : le texte en cours survit à un rechargement, sans créer de note ;
  // il s'efface quand la note part.
  const rouvrirClient = async () => { await page.reload(); await page.waitForSelector("#nav"); await page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, morel.id); await compose.waitFor(); };
  const avantBrouillon = (await notesDuClient(morel.id)).length;
  await compose.click(); await page.keyboard.type("Brouillon du client");
  await page.waitForTimeout(1300);
  await rouvrirClient();
  cas("client : le texte en cours revient dans « Ajouter une note » après un rechargement, aucune note créée", (await compose.inputValue()) === "Brouillon du client"
    && (await notesDuClient(morel.id)).length === avantBrouillon && !(await compose.evaluate((e) => document.activeElement === e)));
  await compose.click(); await page.keyboard.press("End"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#nf-etat")?.textContent === "Enregistré");
  await rouvrirClient();
  cas("client : la note partie, son brouillon s'efface : une seule note, la saisie vide au rechargement", (await compose.inputValue()) === ""
    && (await notesDuClient(morel.id)).filter((n) => n.texte === "Brouillon du client").length === 1
    && await page.evaluate((id) => localStorage.getItem(`fsp-brouillon:${MOI.courtier}:note:client:${id}`) === null, morel.id));
  // Un brouillon du champ Notes de l'ancien formulaire (« champ:r-notes ») revient dans la saisie, ce qui a été ajouté seulement.
  await page.evaluate((id) => localStorage.setItem(`fsp-brouillon:${MOI.courtier}:contact:${id}`, JSON.stringify({ t: Date.now(),
    base: { "champ:r-notes": "Texte d'origine", "champ:r-tel": "" }, val: { "champ:r-notes": "Texte d'origine\nÀ rappeler jeudi", "champ:r-tel": "+41 79 000 00 00" } })), morel.id);
  await rouvrirClient();
  const resteContact = await page.evaluate((id) => JSON.parse(localStorage.getItem(`fsp-brouillon:${MOI.courtier}:contact:${id}`) || "null"), morel.id);
  cas("client : un ancien brouillon du champ Notes du formulaire revient dans « Ajouter une note », sans le texte d'origine ; le reste du brouillon reste",
    (await compose.inputValue()) === "À rappeler jeudi" && resteContact?.val?.["champ:r-tel"] === "+41 79 000 00 00" && !("champ:r-notes" in (resteContact?.val || {})));
  await page.evaluate((id) => localStorage.removeItem(`fsp-brouillon:${MOI.courtier}:contact:${id}`), morel.id);
  await compose.fill("");
  // La note de la fiche (fiche_de) : en tête, épinglée ; sa première ligne est son titre, comme toute note (18.12.2026).
  const avecFiche = await page.evaluate((id) => API.enregistrerRecherche(id, { notes: "Ancien champ\nDeux lignes" }).then(() => true), morel.id).catch(() => false);
  const ficheNote = (await notesDuClient(morel.id)).find((n) => n.fiche_de === morel.id);
  if (ficheNote) {
    await page.reload(); await page.waitForSelector("#nav");
    await page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, morel.id);
    await page.waitForFunction(() => document.querySelectorAll("#nf-cartes .nf-carte").length === 3);
    const premiere = page.locator("#nf-cartes .nf-carte").first();
    cas("client : la note de la fiche en tête, épinglée, sa première ligne en titre", (await premiere.locator(".nf-titre").textContent()) === "Ancien champ"
      && (await premiere.locator('[role="img"][aria-label="Épinglée"]').count()) === 1 && (await premiere.locator(".nf-texte").textContent()).startsWith("Deux lignes"));
  } else cas("client : la note de la fiche s'écrit par le serveur (PUT notes)", false && avecFiche);
  // La relecture (?depuis=) : une note écrite ailleurs arrive dans la fiche ouverte ; le texte en cours ne bouge pas.
  await compose.click(); await page.keyboard.type("En cours");
  await page.evaluate((id) => fetch("/api/gestion/notes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texte: "Écrite ailleurs\npar Greg", liens: [{ genre: "client", cible: id }] }) }), morel.id);
  await page.waitForFunction(() => document.querySelector("#nf-cartes")?.textContent.includes("Écrite ailleurs"), null, { timeout: 5000 }).catch(() => {});
  cas("client : une note écrite ailleurs arrive dans la fiche, sans toucher le texte en cours", (await page.textContent("#nf-cartes")).includes("Écrite ailleurs")
    && (await compose.inputValue()) === "En cours" && await compose.evaluate((e) => document.activeElement === e));
  await compose.fill(""); await page.mouse.click(5, 5);
  // « Voir dans Notes » : seulement quand des notes restent cachées (plus de trois au bureau). L'espace Notes filtré sur
  // le client, « ← Nom » ramène à la fiche.
  for (let i = (await notesDuClient(morel.id)).length; i < 4; i++) await page.evaluate(([id, i]) => API.creerNote({ texte: "Note en plus " + i, liens: [{ genre: "client", cible: id }] }), [morel.id, i]);
  await page.evaluate((id) => A["c-ouvrir"](id), morel.id);
  await page.waitForSelector("#nf-panneau .nf-voir", { timeout: 5000 }).catch(() => {});
  const nbClient = (await notesDuClient(morel.id)).length;
  cas("client : plus de trois notes : trois cartes et « Voir dans Notes », sans nombre", nbClient > 3 && (await page.locator("#nf-cartes .nf-carte").count()) === 3
    && (await page.textContent("#nf-panneau .nf-voir")) === "Voir dans Notes" && (await page.textContent("#nf-panneau .nf-nb")) === String(nbClient));
  // Une note d'un bien seulement : elle compte dans Notes, pas dans la vue filtrée sur ce client.
  await page.evaluate((s) => API.creerNote({ texte: "Note d'un autre bien\nPour @[bien:" + s + "]", liens: [{ genre: "bien", cible: s }] }), await page.evaluate(() => BIENS[BIENS.length - 1].slug));
  await page.click("#nf-panneau .nf-voir");
  await page.waitForSelector(".n-retour-fiche");
  await page.waitForFunction(() => ESPACE_NOTES.liste.some((n) => n.texte.startsWith("Note d'un autre bien")), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  await capture("4-bureau-notes-filtrees");
  // Les puces de filtre comptent les notes de la fiche, comme le sous-titre (relecture du 14.12.2026).
  cas("client : en vue filtrée, les dossiers comptent les notes de la fiche", await page.evaluate((nb) => {
    const p = [...document.querySelectorAll('#n-nav .n-dos[data-a="n-dossier"]')].filter((b) => b.dataset.v !== "corb").map((b) => [b.dataset.v, +b.querySelector(".nb").textContent]);
    return p.some(([k, n]) => k === "client" && n === nb) && p.some(([k, n]) => k === "tout" && n === nb) && p.every(([, n]) => n <= nb);
  }, nbClient));
  cas("client : « Voir les notes » ouvre Notes filtré, « ← Inès Morel » et « Filtré sur Inès Morel »", (await page.textContent(".n-retour-fiche")) === "← Inès Morel"
    && (await page.textContent("#n-sous-fiche")) === `Filtré sur Inès Morel, ${nbClient} notes` && (await page.locator("#n-liste .n-ln").count()) === nbClient);
  await page.click(".n-retour-fiche");
  await page.waitForSelector("#nf-panneau");
  cas("client : « ← Inès Morel » ramène à sa fiche", await page.evaluate((id) => S.vue === "recherches" && S.ouverte === id, morel.id));
  // Une carte ouvre sa note dans Notes, au centre, sans filtre.
  await page.locator("#nf-cartes .nf-carte").nth(1).click();
  await page.waitForSelector(".n-retour-fiche");
  cas("client : une carte ouvre sa note dans Notes, choisie", await page.evaluate(() => S.vue === "notes" && !!ESPACE_NOTES.choix
    && document.querySelector(`#n-liste [data-carte="${ESPACE_NOTES.choix}"]`)?.getAttribute("aria-current") === "true" && !!document.querySelector("#n-note .n-note-int")));
  await page.click(".n-retour-fiche"); await page.waitForSelector("#nf-panneau");
  // Une autre vue efface le retour.
  await page.evaluate(() => { A.aller("notes"); });
  cas("Notes ouvert depuis le menu : ni retour ni filtre", (await page.locator(".n-retour-fiche").count()) === 0 && (await page.locator("#n-sous-fiche").count()) === 0);
  await page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, morel.id);
  await page.waitForSelector("#nf-panneau");
  // L'encart à jour au retour de Notes (relecture du 14.12.2026) : la note de la fiche changée dans Notes, puis une note
  // créée dans Notes filtré sur le client.
  await page.locator("#nf-cartes .nf-carte").first().click();
  await page.waitForSelector(".n-retour-fiche");
  const nfFiche = await page.evaluate(() => ESPACE_NOTES.liste.find((n) => n.id === ESPACE_NOTES.choix));
  await page.evaluate((n) => API.modifierNote(n.id, { texte: "Titre changé\nChangée dans Notes", version: n.version }), nfFiche);
  await page.waitForFunction((id) => ESPACE_NOTES.liste.find((n) => n.id === id)?.texte === "Titre changé\nChangée dans Notes", nfFiche.id, { timeout: 5000 }).catch(() => {});
  await page.click(".n-retour-fiche"); await page.waitForSelector("#nf-panneau");
  await page.waitForFunction(() => document.querySelector("#nf-cartes .nf-carte .nf-texte")?.textContent.includes("Changée dans Notes"), null, { timeout: 2500 }).catch(() => {});
  cas("client : de retour de Notes, l'encart montre le texte changé là-bas", nfFiche.fiche_de === morel.id && (await page.textContent("#nf-cartes .nf-carte .nf-texte")).includes("Changée dans Notes"));
  // Le titre de la note de la fiche se change dans Notes, comme celui de toute note (Greg, 18.12.2026).
  await page.locator("#nf-cartes .nf-carte").first().click();
  await page.waitForSelector(".n-retour-fiche"); await page.waitForSelector("#n-titre");
  const titreLibre = await page.locator("#n-titre").evaluate((e) => !e.readOnly);
  await page.locator("#n-titre").fill("Budget revu");
  await page.keyboard.press("Enter");
  await page.waitForFunction((id) => ESPACE_NOTES.liste.find((n) => n.id === id)?.texte === "Budget revu\nChangée dans Notes", nfFiche.id, { timeout: 5000 }).catch(() => {});
  cas("client : le titre de la note de la fiche se change dans Notes", titreLibre
    && await page.evaluate((id) => ESPACE_NOTES.liste.find((n) => n.id === id)?.texte, nfFiche.id) === "Budget revu\nChangée dans Notes");
  await page.click(".n-retour-fiche"); await page.waitForSelector("#nf-panneau");
  await page.waitForFunction(() => document.querySelector("#nf-cartes .nf-carte .nf-titre")?.textContent === "Budget revu", null, { timeout: 2500 }).catch(() => {});
  cas("client : l'encart montre le nouveau titre", (await page.textContent("#nf-cartes .nf-carte .nf-titre")) === "Budget revu");
  const nbAvantNotes = await page.evaluate(() => +(document.querySelector("#nf-panneau .nf-nb").textContent || 0));
  await page.click("#nf-panneau .nf-voir"); await page.waitForSelector(".n-retour-fiche");
  await page.evaluate((id) => API.creerNote({ texte: "Créée dans Notes filtré", liens: [{ genre: "client", cible: id }] }), morel.id);
  await page.waitForFunction(() => ESPACE_NOTES.liste.some((n) => n.texte === "Créée dans Notes filtré"), null, { timeout: 5000 }).catch(() => {});
  await page.click(".n-retour-fiche"); await page.waitForSelector("#nf-panneau");
  await page.waitForFunction((nb) => document.querySelector("#nf-panneau .nf-nb")?.textContent === String(nb + 1), nbAvantNotes, { timeout: 2500 }).catch(() => {});
  cas("client : de retour de Notes, la note créée là-bas compte et paraît dans l'encart", (await page.textContent("#nf-panneau .nf-nb")) === String(nbAvantNotes + 1)
    && (await page.textContent("#nf-cartes")).includes("Créée dans Notes filtré"));
  cas("client : les notes ne reviennent pas dans sa recherche", !(await page.textContent("#vue .cp-cols")).replace(await page.textContent("#nf-panneau"), "").includes("De la part de"));
  await page.click('[data-a="c-retour"]');

  console.log("Les notes d'un bien : le panneau Notes de la fiche (étape 2)");
  const slugBien = await page.evaluate(() => BIENS[0].slug), nomBien = await page.evaluate(() => BIENS[0].titre);
  await page.evaluate((s) => A.ouvrir(s), slugBien);
  await page.waitForSelector("#nf-panneau");
  cas("bien : « Notes » est le premier panneau de la colonne, avec « Écrire »", await page.evaluate(() => { const p = document.querySelector("#nf-panneau"); return !p.previousElementSibling || !p.previousElementSibling.classList.contains("panneau"); })
    && (await page.textContent('#nf-panneau [data-a="nf-ecrire"]')) === "Écrire");
  await page.click('#nf-panneau [data-a="nf-ecrire"]');
  const ecrit = page.locator("#nf-saisie #nf-texte");
  cas("bien : « Écrire » pose une carte à remplir, le nom du bien en puce, le curseur dedans", (await ecrit.getAttribute("aria-label")) === `Nouvelle note sur ${nomBien}`
    && (await ecrit.getAttribute("placeholder")) === "Écrire ici, @ pour lier un bien ou un client" && await ecrit.evaluate((e) => document.activeElement === e)
    && (await page.textContent("#nf-puces-saisie")).includes(nomBien));
  await page.keyboard.type("Visite samedi\nAvec @Inès");
  await page.waitForSelector('.nf-sugg[role="listbox"][aria-label="Lier un bien ou un client"] [role="option"]');
  cas("bien : @ propose les noms, sans le bien lui-même", (await page.textContent(".nf-sugg")).includes("Inès Morel") && !(await page.textContent(".nf-sugg")).includes(nomBien));
  await page.keyboard.press("Enter");
  cas("bien : Entrée insère le nom, la puce s'ajoute", (await ecrit.inputValue()).endsWith("@Inès Morel ") && (await page.textContent("#nf-puces-saisie")).includes("Inès Morel"));
  await page.mouse.click(5, 5);
  await page.waitForFunction(() => document.querySelector("#nf-etat")?.textContent === "Enregistré");
  const notesBien = (await page.evaluate((s) => fetch("/api/gestion/notes?bien=" + encodeURIComponent(s)).then((r) => r.json()), slugBien)).notes;
  const nb0 = notesBien.find((n) => n.texte.startsWith("Visite samedi"));
  cas("bien : quitter le champ crée la note, liée au bien et au client mentionné", !!nb0 && nb0.liens.some((l) => l.genre === "bien" && l.cible === slugBien)
    && nb0.liens.some((l) => l.genre === "client" && l.cible === morel.id) && nb0.texte.includes(`@[client:${morel.id}]`));
  const carte0 = page.locator("#nf-cartes .nf-carte", { hasText: "Visite samedi" });
  cas("bien : la carte, son titre, le client en puce, sans le bien", (await carte0.locator(".nf-titre").textContent()) === "Visite samedi"
    && (await carte0.locator(".nf-pied").textContent()).includes("Inès Morel") && !(await carte0.locator(".nf-pied").textContent()).includes(nomBien));
  // Une note vide ne part pas.
  await page.click('#nf-panneau [data-a="nf-ecrire"]'); await page.mouse.click(5, 5);
  cas("bien : une carte laissée vide se referme sans rien créer", (await page.locator("#nf-saisie #nf-texte").count()) === 0
    && (await page.evaluate((s) => fetch("/api/gestion/notes?bien=" + encodeURIComponent(s)).then((r) => r.json()), slugBien)).notes.length === notesBien.length);
  // Le brouillon de la carte à remplir : elle revient ouverte avec son texte après un rechargement, sans le curseur ni note.
  await page.click('#nf-panneau [data-a="nf-ecrire"]'); await page.keyboard.type("Brouillon du bien");
  await page.waitForTimeout(1300);
  await page.reload(); await page.waitForSelector("#nav");
  await page.evaluate((s) => A.ouvrir(s), slugBien); await page.waitForSelector("#nf-panneau");
  cas("bien : la carte à remplir revient avec son texte après un rechargement, sans prendre le curseur ni créer de note", (await page.locator("#nf-saisie #nf-texte").count()) === 1
    && (await ecrit.inputValue()) === "Brouillon du bien" && !(await ecrit.evaluate((e) => document.activeElement === e))
    && (await page.evaluate((s) => fetch("/api/gestion/notes?bien=" + encodeURIComponent(s)).then((r) => r.json()), slugBien)).notes.length === notesBien.length);
  await ecrit.fill(""); await page.mouse.click(5, 5);
  await page.waitForTimeout(1200);
  cas("bien : la carte vidée, son brouillon s'efface", await page.evaluate((s) => localStorage.getItem(`fsp-brouillon:${MOI.courtier}:note:bien:${s}`) === null, slugBien));
  // Le retour depuis Notes revient au même endroit de la fiche.
  await page.evaluate(() => { document.getElementById("plan").scrollTop = 120; });
  await carte0.scrollIntoViewIfNeeded();
  const y0 = await page.evaluate(() => document.getElementById("plan").scrollTop);
  await carte0.click();
  await page.waitForSelector(".n-retour-fiche");
  cas("bien : la carte ouvre sa note dans Notes, « ← " + nomBien + " »", (await page.textContent(".n-retour-fiche")) === "← " + nomBien && await page.evaluate((id) => ESPACE_NOTES.choix === id, nb0.id));
  await page.click(".n-retour-fiche"); await page.waitForSelector("#nf-panneau");
  cas("bien : le retour rouvre la fiche, au même endroit", await page.evaluate((s) => S.vue === "fiche" && S.bien === s, slugBien) && Math.abs((await page.evaluate(() => document.getElementById("plan").scrollTop)) - y0) < 2);
  cas("bien et client : aucune erreur dans la page", !erreurs.length || (console.log(erreurs), false));

  console.log("Les partenaires (Greg, 09.12.2026)");
  const nav = await page.evaluate(() => [...document.querySelectorAll("#nav > *")].map((e) => [e.className, e.textContent.replace(/\d+$/, "").trim()]));
  const iContacts = nav.findIndex(([, t]) => t === "Contacts");
  cas("à gauche : Contacts, puis Clients et Partenaires en petit, sans intertitre « Clients »", iContacts > 0
    && nav[iContacts + 1][0] === "sous" && nav[iContacts + 1][1] === "Clients" && nav[iContacts + 2][0] === "sous" && nav[iContacts + 2][1] === "Partenaires"
    && !nav.some(([c, t]) => c === "nav-tete" && t === "Clients"));
  await page.click('#nav [data-v="partenaires"]');
  cas("Partenaires : un carnet vide, sans la recherche des biens, le titre suit le carnet", (await page.innerText("h1.titre-page")).trim() === "Partenaires"
    && (await page.textContent("#vue .vide")).trim() === "Aucun partenaire." && await page.locator(".barre").isHidden()
    && (await page.getAttribute('#nav [data-v="partenaires"]', "aria-current")) === "page");
  const nouveauPartenaire = async (champs) => {
    await page.click('.contacts-tete [data-a="pt-form"]');
    for (const [id, v] of Object.entries(champs)) await page.fill("#" + id, v);
    await page.click('#voile [data-a="pt-ok"]');
    await toast("Partenaire enregistré");
  };
  await page.click('.contacts-tete [data-a="pt-form"]');
  cas("la fiche : Prénom, Nom, E-mail, Téléphone, Société et Notes", (await page.textContent("#f-titre")) === "Nouveau partenaire"
    && JSON.stringify(await page.$$eval("#voile .f-champs label", (l) => l.map((x) => x.textContent))) === JSON.stringify(["Prénom", "Nom", "E-mail", "Téléphone", "Société", "Notes"]));
  await page.fill("#pt-prenom", "Paul");
  await page.click('#voile [data-a="pt-ok"]');
  await toast("Indiquez le nom ou la société");
  cas("sans nom ni société, rien ne part", !(await page.locator("#voile").isHidden()) && await page.evaluate(() => !PARTENAIRES.length));
  await page.click('#voile [data-a="annuler-fen"]');
  await page.click('.contacts-tete [data-a="pt-form"]');
  cas("« Annuler » efface le brouillon du partenaire", (await page.inputValue("#pt-prenom")) === "");
  await page.fill("#pt-prenom", "Alain"); await page.fill("#pt-nom", "Berset");
  await page.mouse.click(5, 5);
  await page.locator("#voile").waitFor({ state: "hidden" });
  await page.click('.contacts-tete [data-a="pt-form"]');
  cas("brouillon : fermée d'un clic à côté, la fiche rouvre avec sa saisie, rien au serveur", (await page.inputValue("#pt-nom")) === "Berset"
    && await page.evaluate(() => Object.keys(localStorage).some((k) => k.endsWith(":partenaire:nouveau"))) && !(await page.evaluate(() => PARTENAIRES.length)));
  await page.fill("#pt-email", "Alain@Etude-Berset.ch"); await page.fill("#pt-tel", "+41 22 310 00 00"); await page.fill("#pt-societe", "Étude Berset");
  await page.click('#voile [data-a="pt-ok"]');
  await toast("Partenaire enregistré");
  cas("enregistré : sa fiche courte, la société sous le nom, le brouillon effacé", (await page.textContent("h1.titre-page")).trim() === "Alain Berset"
    && (await page.textContent(".contact-phrase")).trim() === "Étude Berset" && /\+41 22 310 00 00/.test(await page.textContent(".contact-faits"))
    && /alain@etude-berset\.ch/.test(await page.textContent(".contact-faits"))
    && !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))));
  cas("rangé côté serveur, dans la base, pas dans le dépôt", D1.sqlite.prepare("SELECT COUNT(*) AS n FROM partenaires WHERE nom = 'Berset'").get().n === 1
    && !JSON.stringify(donnees()).includes("Berset"));
  await page.click('[data-a="pt-retour"]');
  await page.locator(".partenaire").first().waitFor();
  await nouveauPartenaire({ "pt-societe": "Zénith Conseil" });
  await page.click('[data-a="pt-retour"]');
  await page.locator(".partenaire").first().waitFor();
  const premier = () => page.textContent(".partenaire .rech-nom");
  cas("« Les plus récents » par défaut : le dernier ajouté d'abord", (await page.inputValue("#partenaires-tri")) === "recent" && (await premier()) === "Zénith Conseil");
  await page.click(".contacts-barre .deroulant"); await page.click('.menu-deroulant .sugg[data-valeur="alpha"]');
  cas("« Ordre alphabétique »", (await premier()) === "Alain Berset");
  await page.click(".contacts-barre .deroulant"); await page.click('.menu-deroulant .sugg[data-valeur="recent"]');
  await page.fill("#partenaires-q", "zenith");
  cas("la recherche par nom", await page.locator(".partenaire").count() === 1 && (await premier()) === "Zénith Conseil");
  await page.fill("#partenaires-q", "etude berset");
  cas("la recherche par société", await page.locator(".partenaire").count() === 1 && (await premier()) === "Alain Berset");
  await page.fill("#partenaires-q", "zzz");
  cas("aucune correspondance", (await page.textContent("#partenaires-liste")).trim() === "Aucun partenaire ne correspond.");
  await page.fill("#partenaires-q", "");
  await page.click('.partenaire [data-a="pt-ouvrir"] >> text=Alain Berset');
  await page.click('.contact-pied [data-a="pt-form"]');
  cas("Modifier reprend ses champs", (await page.textContent("#f-titre")) === "Modifier le partenaire" && (await page.inputValue("#pt-societe")) === "Étude Berset");
  await page.fill("#pt-tel", "+41 79 222 33 44");
  await page.click('#voile [data-a="pt-ok"]');
  await page.locator(".contact-faits", { hasText: "+41 79 222 33 44" }).waitFor({ timeout: 8000 });
  cas("modifié : la fiche et le serveur suivent", /\+41 79 222 33 44/.test(await page.textContent(".contact-faits"))
    && D1.sqlite.prepare("SELECT telephone FROM partenaires WHERE nom = 'Berset'").get().telephone === "+41 79 222 33 44");
  const idAlain = await page.evaluate(() => S.partenaires.ouvert);
  await notesFiche("partenaire", idAlain, () => page.evaluate((id) => { A.aller("partenaires"); A["pt-ouvrir"](id); }, idAlain),
    async () => D1.sqlite.prepare("SELECT notes FROM partenaires WHERE id = ?").get(idAlain).notes);
  await page.click('.contact-pied [data-a="pt-form"]');
  cas("partenaire : Modifier montre la note de la fiche", (await page.inputValue("#pt-notes")) === "De la part de Maître Rochat\nRappeler lundi");
  await page.click('#voile [data-a="annuler-fen"]');
  await page.locator("#voile").waitFor({ state: "hidden" });
  // Un brouillon laissé sur ce partenaire s'efface avec lui.
  await page.click('.contact-pied [data-a="pt-form"]');
  await page.fill("#pt-notes", "Brouillon à effacer");
  await page.mouse.click(5, 5);
  await page.locator("#voile").waitFor({ state: "hidden" });
  const brouillonAvant = await page.evaluate((id) => Object.keys(localStorage).some((k) => k.endsWith(":partenaire:" + id)), idAlain);
  await page.click('.contact-pied [data-a="pt-suppr"]');
  cas("Supprimer demande confirmation", (await page.textContent("#f-titre")) === "Supprimer le partenaire ?");
  await page.click('#voile [data-a="pt-suppr-ok"]');
  await toast("Partenaire supprimé");
  cas("supprimé : son brouillon s'efface avec lui", brouillonAvant && !(await page.evaluate((id) => Object.keys(localStorage).some((k) => k.endsWith(":partenaire:" + id)), idAlain)));
  cas("supprimé : hors de la liste et de la base", (await page.innerText("h1.titre-page")).trim() === "Partenaires" && await page.locator(".partenaire").count() === 1
    && D1.sqlite.prepare("SELECT COUNT(*) AS n FROM partenaires WHERE nom = 'Berset'").get().n === 0);
  await page.click('#nav .sous[data-v="recherches"]');
  cas("Clients : les recherches, inchangées, à part des partenaires, le titre suit le carnet", (await page.innerText("h1.titre-page")).trim() === "Clients"
    && await page.locator(".contact").count() > 0 && !(await page.textContent("#contacts-liste")).includes("Zénith")
    && (await page.getAttribute('#nav [data-v="recherches"].sous', "aria-current")) === "page");
  await page.evaluate(() => A.aller("recherches"));
  console.log("Les réglages et les paramètres d'Alix");
  await page.click('.rail-liens [data-a="reglages"]');
  // Réglages en plis depuis la V2.15.0 : Marbella et Dubaï s'ouvrent d'abord.
  for (const k of ["marbella", "dubai"]) if (await page.locator(`#voile [data-a="r-pli"][data-v="${k}"]`).count()) await page.click(`#voile [data-a="r-pli"][data-v="${k}"]`);
  await page.check('#voile [data-a="porte"][data-k="marbella"]');
  await toast("demande maintenant un mot de passe");
  cas("le site de Marbella se ferme sous mot de passe", lireR2("acces/mots-de-passe.json"));
  // Le verrou des fiches (Greg, 22.11.2026) : un clic, chaque bien de Dubaï reçoit son mot de passe.
  await page.check('#voile [data-a="verrou"][data-k="dubai"]');
  await toast("demandent maintenant le mot de passe de chaque bien");
  cas("un clic verrouille les fiches de Dubaï", lireR2("acces/verrou-dubai.json")
    && await page.isChecked('#voile [data-a="verrou"][data-k="dubai"]')
    && await page.evaluate(() => BIENS.filter((b) => b.site === "dubai" && b.statut !== "privee").every((b) => b.cle)));
  await page.click('#voile [data-a="fermer"]');
  await page.click('#nav [data-a="aller"][data-v="parametres"]');
  await page.click('[data-a="partie"][data-v="1"]');
  await page.click("#p-vitesse-bouton");
  await page.click('.menu-deroulant .sugg[data-valeur="0.9"]');
  await toast("Alix l’applique");
  cas("un paramètre d'Alix s'enregistre", lireR2("acces/alix-reglages.json"));
  // L'Activité (17.12.2026) : Alix endormie met 20 à 60 s à se réveiller ; la porte tient la requête ou répond 503.
  journalAlix.attente = 1500;
  await page.click('#nav [data-a="aller"][data-v="alix"]');
  const enAttente = () => page.evaluate(() => !!document.querySelector("#vue .vide .fp-roue") && document.querySelector("#vue .vide").textContent.trim() === ""
    && !document.querySelector("#vue .rech-item"));
  cas("Activité, journal lent : la roue, sans texte", await enAttente());
  await page.waitForSelector("#vue .rech-item", { timeout: 8000 });
  cas("…puis la liste, sans la roue", (await page.textContent("#vue .rech-nom")).trim() === "Marion" && await page.locator("#vue .fp-roue").count() === 0);
  // Déplier une personne échouait depuis le 19.12.2026 (« href is not defined ») : rien ne s'ouvrait.
  await page.click('#vue [data-a="journal-deplier"]');
  await page.waitForTimeout(500);
  cas("une conversation s'ouvre, avec son message et « Appeler »", await page.evaluate(() => {
    const c = document.querySelector("#vue .rech-corps");
    return c?.querySelector(".extrait p")?.textContent === "Bonjour, la villa est-elle libre ?" && c.querySelector('a[href^="tel:"]')?.getAttribute("href") === "tel:+41790000031";
  }));
  await page.click('#vue [data-a="journal-deplier"]');
  Object.assign(journalAlix, { attente: 0, refus: [503], appels: 0 });
  await page.click('[data-a="alix"][data-v="sept"]');
  await page.waitForTimeout(1500);
  cas("Alix endormie : la roue reste, sans erreur", journalAlix.appels === 1 && await enAttente());
  await page.waitForSelector("#vue .rech-item", { timeout: 9000 });
  cas("…un nouvel essai seul, puis la liste", journalAlix.appels === 2 && (await page.textContent("#vue .rech-nom")).trim() === "Marion");
  Object.assign(journalAlix, { refus: [401, 401], appels: 0 });
  await page.click('[data-a="alix"][data-v="trente"]');
  await page.waitForSelector("#vue .vide:not(:has(.fp-roue))", { timeout: 3000 });
  cas("la clé refusée : l'erreur tout de suite, sans nouvel essai", journalAlix.appels === 1 && (await page.textContent("#vue .vide")).trim() === "La clé du journal d'Alix est refusée (réglage de MEGGA).");
  await page.click('[data-a="alix"][data-v="trente"]');
  await page.waitForSelector("#vue .vide:not(:has(.fp-roue))", { timeout: 3000 });
  cas("…la même période recliquée relit le journal", journalAlix.appels === 2);
  await page.click('#nav [data-a="aller"][data-v="parametres"]');
  await page.click('#nav [data-a="aller"][data-v="alix"]');
  await page.waitForSelector("#vue .rech-item", { timeout: 3000 });
  cas("…revenir sur la page aussi", journalAlix.appels === 3);
  const compteCache = () => page.evaluate(() => getComputedStyle(document.querySelector("#vue .compte")).visibility === "hidden");
  Object.assign(journalAlix, { refus: [401, 401], appels: 0 });
  await page.click('[data-a="alix"][data-v="jour"]');
  await page.waitForSelector("#vue .vide:not(:has(.fp-roue))", { timeout: 3000 });
  cas("en erreur, le nombre reste caché (aucun « 0 personne »)", await compteCache());
  await page.click('#nav [data-a="aller"][data-v="alix"]');
  await page.waitForSelector("#vue .vide:not(:has(.fp-roue))", { timeout: 3000 });
  cas("…« Activité » recliqué dans le menu relit le journal", journalAlix.appels === 2);
  // Une réponse tardive, la page quittée : la page où l'on est n'est pas redessinée (une saisie en cours y reste).
  Object.assign(journalAlix, { attente: 2500, refus: [], appels: 0 });
  await page.click('[data-a="alix"][data-v="sept"]');
  cas("pendant l'attente, le nombre est caché à sa place", await compteCache() && await enAttente());
  await page.click('#nav [data-a="aller"][data-v="parametres"]');
  await page.evaluate(() => { document.querySelector("#vue").firstElementChild.dataset.temoin = "1"; });
  await page.waitForTimeout(3000);
  cas("…la réponse arrivée sur une autre page ne la redessine pas", journalAlix.appels === 1
    && await page.evaluate(() => document.querySelector("#vue").firstElementChild.dataset.temoin === "1"));
  await page.click('#nav [data-a="aller"][data-v="alix"]');
  await page.waitForSelector("#vue .rech-item", { timeout: 3000 });
  cas("…et la liste est là au retour, sans nouvel appel", journalAlix.appels === 1 && !await compteCache());
  journalAlix.attente = 0;

  // Les accès nominatifs (Greg, 06.12.2026), sur ordinateur : la finition de la page Accès.
  console.log("Les accès aux sites");
  await page.evaluate(() => A.aller("acces"));
  await page.waitForSelector('.contacts-tete [data-a="acces-form"]');
  cas("Accès : la recherche des biens se retire, comme sur les Contacts", await page.locator(".barre").isHidden());
  // Les visites de chaque site (Julien, 21.12.2026) : trois cartes, les chiffres et une barre par jour sur 30 jours.
  {
    const jourG = (j) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(Date.now() - j * 86400000));
    D1.sqlite.exec("CREATE TABLE IF NOT EXISTS visites_jour (site TEXT NOT NULL, jour TEXT NOT NULL, vues INTEGER NOT NULL, PRIMARY KEY (site, jour))");
    D1.sqlite.exec("DELETE FROM visites_jour");
    const poser = D1.sqlite.prepare("INSERT INTO visites_jour (site, jour, vues) VALUES (?, ?, ?)");
    for (let j = 0; j < 30; j++) poser.run("geneve", jourG(j), 10 + ((j * 7) % 23));
    for (const j of [0, 3, 12]) poser.run("marbella", jourG(j), 4 + j);
    poser.run("dubai", jourG(45), 99);
    await page.evaluate(() => A.aller("acces"));
    await page.waitForSelector(".visites .visite");
    const vis = await page.evaluate(() => {
      const cartes = [...document.querySelectorAll(".visites .visite")];
      const chiffres = (c) => [...c.querySelectorAll(".visite-n")].map((n) => Number(n.textContent));
      const sec = [...document.querySelectorAll("#vue .section")].find((s) => s.textContent === "Visites");
      const r = cartes.map((c) => c.getBoundingClientRect());
      const barres = cartes[0].querySelectorAll(".v-jour");
      const hauteurs = [...barres].map((b) => b.querySelector("i").style.height);
      return { noms: cartes.map((c) => c.querySelector(".visite-site").textContent), chiffres: cartes.map(chiffres),
        libelles: [...cartes[0].querySelectorAll(".visite-chiffres .sous")].map((s) => s.textContent), barres: cartes.map((c) => c.querySelectorAll(".v-jour").length),
        max: hauteurs.filter((h) => h === "100%").length,
        ecartSection: sec ? r[0].top - sec.getBoundingClientRect().bottom : -1,
        ecartCartes: r.length > 1 && Math.abs(r[0].top - r[1].top) < 1 ? r[1].left - r[0].right : r.length > 1 ? r[1].top - r[0].bottom : -1,
        bordure: getComputedStyle(cartes[0]).borderTopWidth, texte: document.querySelector(".visites").innerText,
        tableau: cartes[0].querySelectorAll(".lecteur-seul table tbody tr").length };
    });
    const somme = (n) => Array.from({ length: n }, (_, j) => 10 + ((j * 7) % 23)).reduce((a, b) => a + b, 0);
    cas("Visites : une carte par site, dans l'ordre des sites", vis.noms.join(",") === "Genève,Dubaï,Marbella");
    cas("Visites : aujourd'hui, 7 jours, 30 jours", vis.libelles.join(",") === "Aujourd’hui,7 jours,30 jours"
      && vis.chiffres[0].join(",") === [somme(1), somme(7), somme(30)].join(",") && vis.chiffres[2].join(",") === "4,11,27");
    cas("Visites : un jour d'il y a 45 jours ne compte pas", vis.chiffres[1].join(",") === "0,0,0");
    cas("Visites : 30 barres par site, la plus haute à 100 %", vis.barres.every((n) => n === 30) && vis.max >= 1);
    cas("Visites : un tableau pour les lecteurs d'écran", vis.tableau === 30);
    cas("Visites : 16 px au moins entre le titre et les cartes, et entre les cartes", vis.ecartSection >= 16 && vis.ecartCartes >= 16);
    cas("Visites : aucun cadre, aucun « · »", vis.bordure === "0px" && !vis.texte.includes("·"));
    await page.hover(".visite:first-child .v-jour:last-child");
    const bulle = await page.evaluate(() => getComputedStyle(document.querySelector(".visite:first-child .v-jour:last-child"), "::after").content);
    cas("Visites : au survol, le jour et ses vues", bulle.includes(`, ${somme(1)} vues`) && /\d{2}\.\d{2}/.test(bulle));
    if (process.env.CAPTURES) {
      await page.evaluate(() => document.querySelector(".visites").scrollIntoView({ block: "center" }));
      await page.waitForTimeout(400);
      await capture("lot3-visites-ordinateur-clair");
      await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
      await page.waitForTimeout(600);
      await capture("lot3-visites-ordinateur-sombre");
      await page.evaluate(() => { delete document.documentElement.dataset.mode; });
    }
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.querySelector("#plan, #vue")?.scrollTo?.(0, 0));
  }
  await page.click('.contacts-tete [data-a="acces-form"]');
  await page.fill("#p-nom", "");
  await page.click('#voile [data-a="acces-ok"]');
  const pied = await page.evaluate(() => { const [a, c] = [document.querySelector('#voile [data-a="annuler-fen"]'), document.querySelector('#voile [data-a="acces-ok"]')];
    const m = document.querySelector("#manque").getBoundingClientRect();
    return { meme: Math.round(a.getBoundingClientRect().top) === Math.round(c.getBoundingClientRect().top), dessus: m.bottom <= c.getBoundingClientRect().top + 1, texte: document.querySelector("#manque").textContent }; });
  cas("un manque : « Créer » reste à la hauteur d'« Annuler », le message au-dessus", pied.meme && pied.dessus);
  cas("le manque relie le dernier élément par « et »", pied.texte === "Il manque le nom et l’identifiant.");
  await page.fill("#p-nom", "Maître Rochat");
  await page.fill("#p-identifiant", "rochat");
  await page.click('#voile [data-a="acces-ok"]');
  await page.waitForSelector("#p-montre");
  await page.click('#voile [data-a="acces-mdp"]');
  await page.fill("#p-mdp", "court");
  await page.click('#voile [data-a="acces-mdp-ok"]');
  cas("Changer le mot de passe : « Changer » reste à la hauteur d'« Annuler »", await page.evaluate(() =>
    Math.round(document.querySelector('#voile [data-a="annuler-fen"]').getBoundingClientRect().top) === Math.round(document.querySelector('#voile [data-a="acces-mdp-ok"]').getBoundingClientRect().top)));
  await page.click('#voile [data-a="annuler-fen"]');
  await page.click('.contacts-tete [data-a="acces-form"]');
  await page.fill("#p-nom", "Visiteur");
  await page.fill("#p-identifiant", "visiteur");
  await page.click('#voile [data-a="acces-duree"][data-v="24h"]');
  cas("Nouvel accès : la fin calculée s'écrit sous la durée", /^Jusqu’au \d{1,2}(er)?\s\S+\s\d{4} à \d{2} h \d{2}$/.test((await page.textContent("#voile .ac-fin")).trim()));
  cas("Nouvel accès : une case par site, « Générer » et la copie sont dans le champ", await page.evaluate(() => {
    const b = [...document.querySelectorAll('#voile [data-a="acces-site"]')];
    const champ = document.querySelector("#p-mdp").getBoundingClientRect(), dans = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return r.left >= champ.left && r.right <= champ.right && r.top >= champ.top && r.bottom <= champ.bottom; };
    return b.length === 3 && b.every((x) => x.type === "checkbox" && x.checked === ACCES.form.sites.includes(x.dataset.v)) && dans('#voile [data-a="acces-generer"]') && dans('#voile [data-a="acces-copier-mdp"]'); }));
  await page.click('#voile [data-a="acces-ok"]');
  await page.waitForSelector("#p-montre");
  await page.click('#voile [data-a="fermer"]');
  cas("un accès qui finit demain : rien de la fin sur la carte (Julien, 19.12.2026)", (await page.locator(".ac-carte:has-text('Visiteur') .ac-etat").count()) === 0 && !/Expire/.test(await page.textContent(".ac-carte:has-text('Visiteur')")));
  // Greg, 09.12.2026 : prénom, nom et identifiant chacun leur champ ; « Mélanie » passe, et l'identifiant se corrige.
  await page.click('.contacts-tete [data-a="acces-form"]');
  cas("Nouvel accès : Prénom, Nom, Identifiant, le prénom d'abord", await page.evaluate(() => [...document.querySelectorAll("#voile .champ label")].slice(0, 3).map((l) => l.textContent).join(",")) === "Prénom,Nom,Identifiant"
    && await page.evaluate(() => document.activeElement.id) === "p-prenom");
  await page.fill("#p-prenom", "Mélanie");
  await page.fill("#p-nom", "Tappin");
  await page.fill("#p-identifiant", "Mélanie");
  await page.click('#voile [data-a="acces-duree"][data-v="7j"]');
  await page.click('#voile [data-a="acces-ok"]');
  await page.waitForSelector("#p-montre");
  cas("« Mélanie » crée l'accès, transmis avec « melanie »", (await page.textContent("#voile")).includes("melanie") && (await page.textContent("#f-titre")) === "Mélanie Tappin");
  await page.click('#voile [data-a="fermer"]');
  // Le menu « … » : Modifier, sans ouvrir la personne.
  await page.hover('.ac-carte:has-text("Mélanie Tappin")');
  await page.click('.ac-carte:has-text("Mélanie Tappin") .ac-plus');
  await page.click('.ac-menu [data-k="acces-form"]');
  cas("Modifier : l'identifiant n'est écrit qu'une fois, dans son champ", !(await page.textContent("#voile .f-entete-fen")).includes("melanie"));
  cas("Modifier montre le prénom, le nom et l'identifiant", (await page.inputValue("#p-prenom")) === "Mélanie" && (await page.inputValue("#p-nom")) === "Tappin" && (await page.inputValue("#p-identifiant")) === "melanie");
  await page.fill("#p-identifiant", "melanie.t");
  // Corriger une personne n'envoie pas ses sites s'ils n'ont pas changé : un site retiré entre-temps sur un autre appareil
  // ne lui est pas rendu.
  const envoiMelanie = page.waitForRequest((r) => /\/api\/gestion\/personnes\/[0-9a-f]{12}$/.test(r.url()) && r.method() !== "GET");
  await page.click('#voile [data-a="acces-ok"]');
  const corpsMelanie = (await envoiMelanie).postDataJSON();
  cas("Modifier l'identifiant n'envoie ni les sites ni l'échéance", corpsMelanie.identifiant === "melanie.t" && !("sites" in corpsMelanie) && !("echeance" in corpsMelanie), Object.keys(corpsMelanie).join());
  await toast("Accès enregistré");
  cas("l'identifiant corrigé est gardé, et la carte ne l'affiche pas", await page.evaluate(() => ACCES.donnees.personnes.find((p) => p.nom === "Mélanie Tappin").identifiant) === "melanie.t"
    && !(await page.textContent(".ac-carte:has-text('Mélanie Tappin')")).includes("melanie"));
  // « Fermer les sessions » (Julien, 21.12.2026) : sur un accès actif, confirmé comme « Révoquer », puis un toast.
  {
    // Dans le menu « … » de la carte, avec Révoquer (page Accès en cartes, V2.22.0).
    const ligne = page.locator(".ac-carte", { hasText: "Mélanie Tappin" });
    const ouvrirMenu = async () => { await ligne.hover(); await ligne.locator(".ac-plus").click(); await page.waitForSelector(".ac-menu"); };
    await ouvrirMenu();
    const bouton = page.locator('.ac-menu [data-k="acces-fermer-sessions"]');
    cas("Accès : « Fermer les sessions » sur un accès actif", await bouton.count() === 1 && (await bouton.textContent()).trim() === "Fermer les sessions"
      && await page.$$eval(".ac-menu .ac-menu-groupe:last-child [role=menuitem]", (l) => l.map((x) => x.textContent.trim()).join("|")) === "Fermer les sessions|Révoquer|Supprimer");
    // Caché pour un accès révoqué ou expiré : la même ligne, dessinée dans ces deux états.
    const caches = await page.evaluate(() => {
      const p = accesDe(ACCES.donnees.personnes.find((x) => x.nom === "Mélanie Tappin").id), ouvert = ACCES.ouvert, liste = ACCES.donnees.personnes;
      try {
        return ["revoquee", "expiree"].map((etat) => { ACCES.donnees.personnes = [{ ...p, etat }]; ACCES.ouvert = p.id; return vueAcces().includes("acces-fermer-sessions"); });
      } finally { ACCES.donnees.personnes = liste; ACCES.ouvert = ouvert; }
    });
    cas("Accès : pas de « Fermer les sessions » pour un accès révoqué ou expiré", caches.join() === "false,false");
    if (process.env.CAPTURES) {
      await page.waitForSelector(".toast", { state: "hidden", timeout: 10000 }).catch(() => {});
      await ligne.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await capture("lot3b-fiche-acces-ordinateur-clair");
      await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
      await page.waitForTimeout(600);
      await capture("lot3b-fiche-acces-ordinateur-sombre");
      await page.evaluate(() => { delete document.documentElement.dataset.mode; });
    }
    // Redessiner la page a fermé le menu.
    await ouvrirMenu();
    const fermetures = [];
    const noter = (r) => { if (/\/api\/gestion\/personnes\/[0-9a-f]{12}\/fermer-sessions$/.test(r.url())) fermetures.push({ methode: r.method(), corps: r.postDataJSON() }); };
    page.on("request", noter);
    await bouton.click();
    const pied = page.locator('#voile [data-a="acces-fermer-sessions-ok"]');
    cas("« Fermer les sessions » demande une confirmation, comme « Révoquer »", (await page.textContent("#f-titre")) === "Fermer les sessions ?"
      && (await page.textContent("#voile")).includes("Mélanie Tappin") && (await pied.textContent()) === "Fermer les sessions"
      && await pied.evaluate((b) => b.classList.contains("btn-rouge")) && await page.locator('#voile [data-a="annuler-fen"]').count() === 1);
    if (process.env.CAPTURES) {
      await page.waitForTimeout(300);
      await capture("lot3b-confirmation-ordinateur-clair");
      await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
      await page.waitForTimeout(600);
      await capture("lot3b-confirmation-ordinateur-sombre");
      await page.evaluate(() => { delete document.documentElement.dataset.mode; });
    }
    await page.click('#voile [data-a="annuler-fen"]');
    await calme();
    cas("Annuler ne ferme rien", fermetures.length === 0 && await page.locator("#voile .fenetre").count() === 0);
    await ouvrirMenu();
    await bouton.click();
    await pied.click();
    await toast("Sessions fermées.");
    page.off("request", noter);
    const apres = await page.evaluate(() => API.personnes().then((r) => r.personnes.find((p) => p.nom === "Mélanie Tappin")));
    cas("Fermer les sessions : un seul envoi, le toast, l'accès reste actif avec le même identifiant", fermetures.length === 1 && fermetures[0].methode === "POST"
      && JSON.stringify(fermetures[0].corps) === "{}" && await page.locator("#voile .fenetre").count() === 0
      && apres.etat === "active" && apres.identifiant === "melanie.t");
  }
  // Le tri des accès (Greg, vocal du 10.12.2026), comme les clients : « Dernière connexion » d'abord (maquette du
  // 19.12.2026), le dernier accès donné, ou l'alphabet.
  const nomsAcces = () => page.$$eval("#ac-personnes > .ac-cartes:first-child .ac-nom", (l) => l.map((x) => x.textContent));
  const actifs = await page.evaluate(() => ACCES.donnees.personnes.filter((p) => p.etat === "active").map((p) => p.nom));
  cas("Accès : « Dernière connexion » par défaut", (await page.inputValue("#acces-tri")) === "connexion");
  await page.click(".acces-barre .deroulant"); await page.click('.menu-deroulant .sugg[data-valeur="recent"]');
  // La date de création est à la seconde : deux accès créés dans la même seconde se départagent par le nom.
  const recents = await page.evaluate(() => { const l = ACCES.donnees.personnes, cree = (n) => l.find((p) => p.nom === n).cree, max = Math.max(...l.map((p) => p.cree || 0));
    return { premier: cree(document.querySelector("#vue .ac-cartes .ac-nom").textContent), melanie: cree("Mélanie Tappin"), max }; });
  cas("Accès : « Les plus récents », le dernier accès donné d'abord", recents.premier === recents.max && recents.melanie === recents.max);
  await page.click(".acces-barre .deroulant"); await page.click('.menu-deroulant .sugg[data-valeur="alpha"]');
  const alpha = await nomsAcces();
  cas("Accès : « Ordre alphabétique », les actifs seuls dans la grille", alpha.join("|") === [...actifs].sort((a, b) => a.localeCompare(b, "fr")).join("|"));
  // La dernière connexion d'abord, sur l'un des trois sites (Greg, 14.12.2026) ; jamais connecté, après. Les accès
  // d'essai ne se sont jamais connectés : la dernière connexion est posée ici, sauf pour le premier par l'alphabet.
  const connectes = await page.evaluate(() => { const l = ACCES.donnees.personnes.filter((p) => p.etat === "active").sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    l.forEach((p, i) => { p.derniere = i ? 1_800_000_000 + i * 60 : null; }); return l.slice(1).reverse().map((p) => p.nom).concat(l[0].nom); });
  await page.click(".acces-barre .deroulant"); await page.click('.menu-deroulant .sugg[data-valeur="connexion"]');
  cas("Accès : « Dernière connexion », la plus récente en tête, jamais connecté après", (await nomsAcces()).join("|") === connectes.join("|"));
  // La grille (Julien, 19.12.2026) : 4 colonnes à 1440 px ; sur la carte, le nom, les sites et un seul repère, ni
  // identifiant ni nombre de connexions ; des filtres par site sans chiffre.
  const grilleAc = await page.evaluate(() => ({ colonnes: getComputedStyle(document.querySelector(".ac-cartes")).gridTemplateColumns.split(" ").length,
    filtres: [...document.querySelectorAll('[data-a="acces-filtre"]')].map((b) => b.textContent).join("|"),
    repere: [...document.querySelectorAll(".ac-carte")].every((c) => c.querySelectorAll(".ac-mini, .ac-etat").length === 1),
    texte: document.querySelector("#ac-liste").textContent }));
  cas("Accès : 4 colonnes à 1440 px", grilleAc.colonnes === 4, String(grilleAc.colonnes));
  // L'écran reste fixe (planches 45 et 47) : la liste défile dans son cadre, le titre et le mot de passe commun restent.
  const cadreAc = await page.evaluate(() => { const l = document.querySelector("#ac-liste"); const avant = document.querySelector(".ac .titre-page").getBoundingClientRect().top;
    l.scrollTop = 9999; const pl = document.querySelector("#plan"); pl.scrollTop = 9999; return { defile: getComputedStyle(l).overflowY, page: pl.scrollTop, titre: document.querySelector(".ac .titre-page").getBoundingClientRect().top === avant }; });
  cas("Accès : la liste défile dans son cadre, la page reste en place", cadreAc.defile === "auto" && cadreAc.page === 0 && cadreAc.titre, JSON.stringify(cadreAc));
  // Rien de vide sous les visites : les tableaux des lecteurs d'écran n'allongent pas la liste.
  const finAc = await page.evaluate(() => { const l = document.querySelector("#ac-liste"); l.scrollTop = 9999;
    return Math.round(l.getBoundingClientRect().bottom - document.querySelector(".visites").getBoundingClientRect().bottom); });
  cas("Accès : la liste finit sur les visites, sans vide dessous", finAc >= 0 && finAc <= 40, finAc + " px");
  // Une recherche repart du haut : le résultat se voit, même la liste défilée.
  await page.fill("#acces-q", "tapp");
  cas("Accès : la liste défilée, une recherche montre son résultat", await page.evaluate(() => { const l = document.querySelector("#ac-liste").getBoundingClientRect(), c = document.querySelector(".ac-carte").getBoundingClientRect(); return c.top >= l.top && c.bottom <= l.bottom; }));
  await page.fill("#acces-q", "");
  await page.evaluate(() => { document.querySelector("#ac-liste").scrollTop = 0; });
  cas("Accès : filtres « Tous », « Genève », « Dubaï », « Marbella », sans chiffre", grilleAc.filtres === "Tous|Genève|Dubaï|Marbella");
  cas("Accès : un seul repère par carte, sans identifiant ni connexions", grilleAc.repere && !/connexions?\b|rochat|melanie|visiteur\b/.test(grilleAc.texte));
  await page.click('[data-a="acces-filtre"][data-v="dubai"]');
  cas("Accès : le filtre Dubaï ne garde que les accès de Dubaï", await page.evaluate(() => [...document.querySelectorAll(".ac-carte")].every((c) => ACCES.donnees.personnes.find((p) => p.id === c.dataset.id).sites.includes("dubai"))));
  await page.click('[data-a="acces-filtre"][data-v="tous"]');
  await page.fill("#acces-q", "tapp");
  cas("Accès : la recherche garde le champ et trouve par le nom", await page.evaluate(() => document.activeElement.id === "acces-q" && [...document.querySelectorAll(".ac-carte .ac-nom")].map((x) => x.textContent).join() === "Mélanie Tappin"));
  await page.fill("#acces-q", "");
  // Le « … » : caché au repos, visible au survol ; un clic ne l'ouvre pas sur la personne ; Échap le ferme et rend le focus.
  const carteM = page.locator(".ac-carte", { hasText: "Mélanie Tappin" });
  await page.mouse.move(0, 0);
  const repos = await carteM.locator(".ac-plus").evaluate((b) => getComputedStyle(b).opacity);
  await carteM.hover();
  await page.waitForTimeout(200);
  cas("« … » : caché au repos, visible au survol", repos === "0" && await carteM.locator(".ac-plus").evaluate((b) => getComputedStyle(b).opacity) === "1");
  await carteM.locator(".ac-plus").click();
  cas("« … » : le menu s'ouvre sans ouvrir la personne, avec ses gestes", !(await page.evaluate(() => ACCES.ouvert)) && await page.evaluate(() =>
    [...document.querySelectorAll(".ac-menu-groupe")].map((g) => [...g.querySelectorAll("button")].map((b) => b.textContent).join(",")).join("|")) === "Mot de passe,Biens,Modifier|Fermer les sessions,Révoquer,Supprimer"
    && await page.evaluate(() => document.querySelector(".ac-menu .rouge").textContent === "Supprimer"));
  await page.keyboard.press("Escape");
  cas("« … » : Échap ferme le menu et rend le focus au bouton", await page.locator(".ac-menu").count() === 0 && await page.evaluate(() => document.activeElement.classList.contains("ac-plus")));
  await page.keyboard.press("Enter");
  cas("« … » au clavier : le premier geste prend le focus", await page.evaluate(() => document.activeElement.textContent === "Mot de passe"));
  await page.keyboard.press("ArrowDown");
  cas("« … » au clavier : ↓ passe au geste suivant", await page.evaluate(() => document.activeElement.textContent === "Biens"));
  await page.mouse.click(5, 5);
  cas("« … » : un clic dehors ferme le menu", await page.locator(".ac-menu").count() === 0);
  // Le menu se voit en entier, même sur un écran bas : hors du cadre de la liste, qui le couperait.
  for (const [width, height] of [[1440, 900], [1440, 720], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(200);
    for (const i of [0, (await page.locator("#ac-personnes .ac-carte").count()) - 1]) {
      const c = page.locator("#ac-personnes .ac-carte").nth(i);
      await c.scrollIntoViewIfNeeded(); await c.hover(); await page.waitForTimeout(150);
      await c.locator(".ac-plus").click();
      await page.waitForTimeout(250);
      const vus = await page.evaluate(() => [...document.querySelectorAll(".ac-menu [role=menuitem]")].map((b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 2)) && b.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 2)); }));
      cas(`« … » à ${width} × ${height}, carte ${i + 1} : chaque geste se voit et se touche`, vus.length > 1 && vus.every(Boolean), vus.join());
      await page.keyboard.press("Escape");
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // La carte ouvre la personne : sites et validité, sans identifiant ; « ← Accès » et le retour du navigateur ramènent à la liste.
  await carteM.locator(".ac-nom").click();
  await page.waitForSelector(".ac-p");
  const ficheAc = await page.evaluate(() => ({ nom: document.querySelector(".ac-p-nom").textContent, gestes: [...document.querySelectorAll(".ac-actions .btn")].map((b) => b.textContent.trim()).join("|"),
    plein: document.querySelector('.ac-actions [data-a="acces-voir"]').classList.contains("btn-blanc"), bas: [...document.querySelectorAll(".ac-gestes button")].map((b) => b.textContent).join("|"), texte: document.querySelector(".ac-p").textContent }));
  cas("la personne : son nom, Biens, Modifier et Mot de passe en bouton plein", ficheAc.nom === "Mélanie Tappin" && ficheAc.gestes === "Biens|Modifier|Mot de passe" && !ficheAc.plein);
  cas("la personne : Fermer les sessions, Révoquer et Supprimer en bas, sans identifiant", ficheAc.bas === "Fermer les sessions|Révoquer|Supprimer" && !ficheAc.texte.includes("melanie") && /Jusqu’au/.test(ficheAc.texte) && ficheAc.texte.includes("Jamais connecté"));
  // Rechargée, la page revient sur la personne, sans page de plus dans l'historique.
  const pagesAvant = await page.evaluate(() => history.length);
  await page.reload();
  await page.waitForSelector(".ac-p-nom");
  cas("la personne rechargée revient, l'historique ne s'allonge pas", (await page.textContent(".ac-p-nom")) === "Mélanie Tappin" && await page.evaluate(() => history.length) === pagesAvant);
  await page.goBack();
  await page.waitForSelector(".ac-cartes");
  cas("le retour du navigateur ramène à la liste", !(await page.evaluate(() => ACCES.ouvert)));
  await carteM.locator(".ac-ouvrir").click();
  await page.click('[data-a="acces-retour"]');
  cas("« ← Accès » ramène à la liste, sur la carte", await page.evaluate(() => !ACCES.ouvert && document.activeElement.closest(".ac-carte")?.textContent.includes("Mélanie Tappin")));
  // Couper le mot de passe commun de Marbella (fermé plus haut) : confirmé d'abord.
  await page.click('[data-a="acces-commun"][data-k="marbella"]');
  cas("décocher Marbella demande une confirmation, la case reste cochée d'ici là", (await page.textContent("#f-titre")) === "Mot de passe commun de Marbella" && await page.isChecked('[data-a="acces-commun"][data-k="marbella"]'));
  await page.click('#voile [data-a="acces-commun-ok"]');
  await toast("n’ouvre plus Marbella");
  cas("coupé, Marbella est décoché", !(await page.isChecked('[data-a="acces-commun"][data-k="marbella"]')));
  // Le dernier accès permanent d'un site coupé : le refus arrive confirmation fermée.
  await page.hover('.ac-carte:has-text("Maître Rochat")');
  await page.click('.ac-carte:has-text("Maître Rochat") .ac-plus');
  await page.click('.ac-menu [data-k="acces-revoquer"]');
  await page.click('#voile [data-a="acces-revoquer-ok"]');
  await toast("dernier accès permanent");
  cas("le refus de révoquer le dernier accès permanent arrive confirmation fermée", await page.locator('#voile [data-a="acces-revoquer-ok"]').count() === 0);
  // Réglages : « Coupé », et le geste qui le rétablit (un mot de passe neuf).
  await page.click('.rail-liens [data-a="reglages"]');
  await page.click('#voile [data-a="r-pli"][data-v="marbella"]');
  cas("Réglages : « Coupé » pour Marbella, avec « Générer »", /Coupé/.test(await page.textContent("#voile")) && await page.locator('#voile [data-a="generer"][data-v="marbella"]').count() === 1);
  await page.click('#voile [data-a="generer"][data-v="marbella"]');
  await toast("Nouveau mot de passe enregistré");
  cas("un mot de passe neuf depuis Réglages rétablit le mot de passe commun", await page.locator("#mdp-marbella").count() === 1
    && await page.evaluate(() => API.personnes().then((r) => r.commun.marbella === true)));
  await page.click('#voile [data-a="fermer"]');

  // Les biens par accès (Greg, vocal du 09.12.2026) : la fenêtre Biens, ce qui part au serveur, la vignette floue, et
  // la question à la création d'un bien.
  console.log("Les biens par accès");
  const envois = [];
  page.on("request", (r) => { if (r.method() === "PUT" && /\/api\/gestion\/personnes\//.test(r.url())) envois.push({ chemin: new URL(r.url()).pathname.replace("/api/gestion", ""), corps: r.postDataJSON() }); });
  const BLOQUE = { carte: "cadenas", flou: false, texte: true, mdp: true };
  const ouvrirBiens = async (nom) => {
    if (await page.evaluate(() => !!ACCES.ouvert)) await page.click('[data-a="acces-retour"]');
    const carte = page.locator(".ac-carte", { hasText: nom });
    await carte.hover(); await carte.locator(".ac-plus").click();
    await page.click('.ac-menu [data-k="acces-biens"]');
    await page.waitForSelector("#biens-liste");
  };
  const personne = (nom) => page.evaluate((n) => API.personnes().then((r) => r.personnes.find((p) => p.nom === n)), nom);
  await page.evaluate(() => A.aller("acces"));
  await page.waitForSelector(".ac-carte");
  await ouvrirBiens("Mélanie Tappin");
  const tous = await page.evaluate(() => { const p = accesDe(ACCES.biens.id); return BIENS.filter((b) => p.sites.includes(b.site) && !["privee", "archivee"].includes(b.statut)).map((b) => b.slug); });
  const exclus = await page.evaluate(() => BIENS.filter((b) => ["privee", "archivee"].includes(b.statut)).map((b) => b.slug));
  // Une case par bien, cochée quand il est ouvert (Julien, 24.12.2026) ; les réglages des biens bloqués dans « Bloqués ».
  const caseDe = (slug) => `#biens-liste [data-a="biens-etat"][data-k="${slug}"]`;
  const ouvert = (slug) => page.isChecked(caseDe(slug));
  const montres = () => page.evaluate(() => [...document.querySelectorAll('#biens-liste [data-a="biens-etat"]')].map((c) => c.dataset.k));
  const comptes = () => page.evaluate(() => [...document.querySelectorAll("#biens-vues button")].map((x) => x.textContent).join("|"));
  const compte = (bloques) => `Tous|Ouverts ${tous.length - bloques}|Bloqués ${bloques}`;
  const vueBiens = (v) => page.click(`#biens-vues [data-v="${v}"]`);
  const caseTout = () => page.evaluate(() => { const c = document.querySelector("#biens-tout"); return c.indeterminate ? "partiel" : c.checked ? "ouvert" : "bloqué"; });
  const reglage = (r, slug = "") => `#biens-liste [data-a="biens-regle"][data-v="${r}"][data-k="${slug}"]`;
  const reglages = (slug = "") => page.evaluate((x) => [...document.querySelectorAll(`#biens-liste [data-a="biens-regle"][data-k="${x}"]`)].map((c) => c.closest("label").textContent + (c.checked ? " oui" : "")).join("|"), slug);
  const deplier = (slug) => page.click(`#biens-liste [data-a="biens-plier"][data-v="${slug}"]`);
  const sousLigne = (slug) => page.textContent(`#biens-liste .bien-l[data-bien="${slug}"] .sous`);
  // Après l'enregistrement, la page relit les mots de passe des biens et redessine ses cartes : un clic juste avant se perdrait.
  const enregistrerBiens = async () => { envois.length = 0; const relus = page.waitForResponse((r) => r.request().method() === "GET" && r.url().endsWith("/api/gestion/acces")); await page.click('#voile [data-a="biens-ok"]'); await toast("Biens enregistrés"); await (await relus).finished(); return envois.find((e) => /^\/personnes\/[0-9a-f]{12}$/.test(e.chemin))?.corps; };
  const auDepart = await montres();
  cas("Biens : « Biens » ouvre la fenêtre, avec le nom de l'accès", (await page.textContent("#f-titre")) === "Biens" && (await page.textContent("#voile .f-entete-fen p")) === "Mélanie Tappin");
  cas("Biens : chaque bien des sites de l'accès une seule fois, sans mandat hors marché ni archivé", auDepart.length === tous.length && tous.every((x) => auDepart.includes(x))
    && exclus.length > 0 && !exclus.some((x) => auDepart.includes(x)));
  cas("Biens : tout est coché au départ, « Bloqués 0 » ne s'ouvre pas", (await comptes()) === compte(0) && (await caseTout()) === "ouvert"
    && await page.locator("#biens-liste .case:not(:checked)").count() === 0 && await page.isDisabled('#biens-vues [data-v="bloques"]'));
  // Le bien bloqué avec ses réglages : un bien de Genève dont la photo de carte se charge (même origine que la gestion).
  const cible = await page.evaluate(async (l) => { for (const s of l) { const b = bienDe(s); if (b.site === "geneve" && vignette(b) && (await fetch(vignette(b))).ok) return { slug: s, titre: b.titre, image: nomImage(vignette(b)) }; } return null; }, tous);
  const [second, troisieme] = tous.filter((x) => x !== cible.slug);
  // La fenêtre garde sa hauteur pendant la recherche, même sans résultat.
  const hauteurFen = () => page.evaluate(() => document.querySelector("#voile .fenetre").getBoundingClientRect().height);
  const fenAvant = await hauteurFen();
  await page.fill("#biens-q", "zzzzzz");
  cas("Biens : la fenêtre garde sa hauteur pendant une recherche sans résultat", (await montres()).length === 0 && (await page.textContent("#biens-liste")) === "Aucun bien."
    && Math.abs((await hauteurFen()) - fenAvant) <= 1);
  await page.fill("#biens-q", cible.titre);
  const ecartQ = await page.evaluate(() => document.querySelector("#biens-liste").getBoundingClientRect().top - document.querySelector("#biens-q").getBoundingClientRect().bottom);
  const trouves = await montres();
  cas("Biens : la recherche trouve le bien, 16 px au moins sous le champ", trouves.length >= 1 && trouves.length < tous.length && ecartQ >= 16 && trouves.includes(cible.slug), `${trouves.length}, ${ecartQ}`);
  await page.fill("#biens-q", "geneve " + cible.titre.split(" ").reverse().join(" "));
  cas("Biens : les mots se cherchent dans n'importe quel ordre, avec le site", (await montres()).includes(cible.slug) && (await montres()).length < tous.length);
  // Pendant une recherche, la case du haut n'agit que sur les biens trouvés.
  await page.fill("#biens-q", "marbella");
  const duSite = await montres();
  cas("recherche : la case du haut dit combien de biens elle règle", (await page.textContent(".biens-tout")) === `Ouvrir ces ${duSite.length} biens` && duSite.length > 1 && duSite.length < tous.length);
  await page.click("#biens-tout");
  cas("…décochée, elle ne bloque que ceux-là", (await comptes()) === `Tous|Ouverts 0|Bloqués ${duSite.length}` && (await page.fill("#biens-q", ""), await comptes()) === compte(duSite.length));
  await page.fill("#biens-q", "marbella"); await page.click("#biens-tout"); await page.fill("#biens-q", "");
  cas("…recochée, elle les rouvre", (await comptes()) === compte(0) && (await caseTout()) === "ouvert");
  await page.click(caseDe(cible.slug));
  cas("décocher un bien le bloque : les comptes suivent, « Tout ouvrir » passe en partiel", !(await ouvert(cible.slug)) && (await comptes()) === compte(1) && (await caseTout()) === "partiel");
  await vueBiens("bloques");
  cas("« Bloqués » : le seul bien bloqué, sous les quatre réglages communs, et le mot de passe du bien accepté", JSON.stringify(await montres()) === JSON.stringify([cible.slug])
    && (await reglages()) === "Carte masquée|Photo floutée|Texte caché|Mot de passe du bien oui" && !(await sousLigne(cible.slug)).includes("Carte"), await reglages());
  await vueBiens("tous");
  await page.click(caseDe(second)); await page.click(caseDe(troisieme));
  cas("trois biens bloqués : les comptes suivent", (await comptes()) === compte(3));
  await vueBiens("bloques");
  await deplier(cible.slug);
  await page.click(reglage("flou", cible.slug)); await page.click(reglage("texte", cible.slug)); await page.click(reglage("mdp", cible.slug));
  cas("un bien réglé à part : ses cases changent, les réglages communs restent", (await reglages(cible.slug)) === "Carte masquée|Photo floutée oui|Texte caché oui|Mot de passe du bien"
    && (await reglages()) === "Carte masquée|Photo floutée|Texte caché|Mot de passe du bien oui");
  await page.click(reglage("masquee", cible.slug));
  cas("Carte masquée : plus d'autre réglage", (await reglages(cible.slug)) === "Carte masquée oui");
  await page.click(reglage("masquee", cible.slug));
  cas("de retour au cadenas, la photo floutée et le texte caché sont gardés", (await reglages(cible.slug)) === "Carte masquée|Photo floutée oui|Texte caché oui|Mot de passe du bien");
  await deplier(troisieme);
  await page.click(reglage("masquee", troisieme));
  cas("replié, un bien réglé à part dit ses réglages, les autres leur lieu", (await sousLigne(cible.slug)) === "Photo floutée, texte caché" && !/floutée|masquée|cadenas/i.test(await sousLigne(second)));
  await page.click(caseDe(cible.slug));
  cas("un bien coché dans « Bloqués » reste à sa place", (await ouvert(cible.slug)) && (await comptes()) === compte(2) && (await montres()).length === 3);
  await page.click(caseDe(cible.slug));
  await capture("biens-bloques");
  cas("rebloqué, il retrouve ses réglages", (await sousLigne(cible.slug)) === "Photo floutée, texte caché" && (await comptes()) === compte(3));
  const corps = await enregistrerBiens();
  const iFlous = envois.findIndex((e) => e.chemin === "/personnes/flous"), iBiens = envois.findIndex((e) => /^\/personnes\/[0-9a-f]{12}$/.test(e.chemin));
  const flou = iFlous >= 0 ? envois[iFlous].corps.flous : {};
  cas("la vignette floue de la carte part avant la liste : 16 px de large, en JPEG", iFlous >= 0 && iFlous < iBiens && Object.keys(flou).join() === cible.image
    && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,4000}$/.test(flou[cible.image])
    && await page.evaluate((d) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth === 16); i.onerror = () => ok(false); i.src = d; }), flou[cible.image]));
  const REGLE_CIBLE = { carte: "cadenas", flou: true, texte: false, mdp: false }, MASQUEE = { ...BLOQUE, carte: "masquee" };
  const memes = (x, y) => { const tri = (o) => o && typeof o === "object" ? Object.fromEntries(Object.entries(o).sort().map(([k, v]) => [k, tri(v)])) : o; return JSON.stringify(tri(x)) === JSON.stringify(tri(y)); };
  cas("la liste envoyée : les autres biens ouverts, les trois biens avec leurs réglages", memes(corps, { biens: { autres: "ouvert", liste: { [cible.slug]: REGLE_CIBLE, [second]: BLOQUE, [troisieme]: MASQUEE } }, biensAvant: null }), JSON.stringify(corps));
  const lue = await personne("Mélanie Tappin");
  cas("le serveur garde la liste de l'accès", memes(lue.biens?.liste?.[cible.slug], REGLE_CIBLE) && lue.biens.autres === "ouvert");
  cas("la vignette floue est rangée pour les sites", lireR2("acces/flous.json"));
  await page.click('.ac-carte:has-text("Mélanie Tappin") .ac-ouvrir');
  cas("la personne dit combien de biens lui sont ouverts, et la règle de chacun", (await page.textContent(".ac-p")).includes(`${tous.length - 3} biens ouverts sur ${tous.length}`)
    && await page.locator(".ac-p .ac-bien").count() === tous.length && await page.locator(".ac-p .ac-bloque").count() === 3);
  await page.click('[data-a="acces-retour"]');
  // Un bien bloqué dont le mot de passe ouvre la fiche pour cet accès : la fiche de la gestion montre ce mot de passe.
  await page.waitForFunction((x) => bienDe(x).reserve && bienDe(x).cle, second, { timeout: 8000 }).catch(() => {});
  const reserve = await page.evaluate((x) => ({ reserve: !!bienDe(x).reserve, cle: bienDe(x).cle, verrou: REGLAGES.verrous[bienDe(x).site] }), second);

  await page.evaluate((x) => A.ouvrir(x), second); await page.waitForSelector(".f-titre");
  cas("la fiche d'un bien réservé montre son mot de passe", reserve.reserve && !!reserve.cle && (await page.textContent(".f-mdp")).includes(reserve.cle)
    && (await page.textContent(".f-mdp")).startsWith(reserve.verrou ? "Fiche verrouillée" : "Mot de passe du bien"));
  await page.evaluate(() => A.aller("acces"));
  await page.waitForSelector(".ac-carte");
  await ouvrirBiens("Mélanie Tappin");
  cas("rouverte, la fenêtre reprend les biens bloqués", (await comptes()) === compte(3) && !(await ouvert(cible.slug)) && !(await ouvert(second)) && (await caseTout()) === "partiel");
  await vueBiens("bloques");
  cas("…et leurs réglages", (await sousLigne(cible.slug)) === "Photo floutée, texte caché" && (await sousLigne(troisieme)) === "Carte masquée" && (await reglages()) === "Carte masquée|Photo floutée|Texte caché|Mot de passe du bien oui");
  await vueBiens("tous");
  // La case du haut : partielle, puis tout ouvert, puis tout bloqué, puis les choix d'avant.
  await page.click("#biens-tout");
  const toutOuvert = [await caseTout(), await comptes()];
  await page.click("#biens-tout");
  const toutBloque = [await caseTout(), await comptes()];
  await page.click("#biens-tout");
  cas("« Tout ouvrir » : tout ouvert, puis tout bloqué, puis les choix d'avant", JSON.stringify([toutOuvert, toutBloque, [await caseTout(), await comptes(), await ouvert(second)]])
    === JSON.stringify([["ouvert", compte(0)], ["bloqué", compte(tous.length)], ["partiel", compte(3), false]]));
  await page.click("#biens-tout"); await page.click("#biens-tout");
  const bloqueTout = { autres: BLOQUE, liste: { [cible.slug]: REGLE_CIBLE, [troisieme]: MASQUEE } };
  cas("tout bloqué : le blocage part pour tous, les biens réglés à part gardent leurs réglages", memes(await enregistrerBiens(), { biens: bloqueTout, biensAvant: lue.biens }));
  // Un réglage commun change tous les biens bloqués, sauf ceux qui sont réglés à part.
  await ouvrirBiens("Mélanie Tappin");
  await vueBiens("bloques");
  await page.click(reglage("flou"));
  cas("un réglage commun suit pour chaque bien, le bien masqué reste masqué", (await sousLigne(troisieme)) === "Carte masquée" && await page.locator("#biens-liste .bien-photo.flou").count() === tous.length - 1);
  await page.click(reglage("flou"));
  await vueBiens("tous");
  await page.click("#biens-tout");
  cas("« Tout ouvrir » : tout est ouvert", (await comptes()) === compte(0) && (await caseTout()) === "ouvert");
  // Un bien archivé plus tôt dans cette suite n'est pas dans la fenêtre : il garde le blocage qu'il tenait des autres.
  const archives = await page.evaluate(() => { const p = accesDe(ACCES.biens.id); return BIENS.filter((b) => p.sites.includes(b.site) && b.statut === "archivee").map((b) => b.slug); });
  const resteBloque = archives.length ? { autres: "ouvert", liste: Object.fromEntries(archives.map((x) => [x, BLOQUE])) } : null;
  cas("« Tout ouvrir » après un blocage général : seul un bien archivé reste bloqué", memes(await enregistrerBiens(), { biens: resteBloque, biensAvant: bloqueTout }));
  // Sans bien archivé bloqué, « Tout ouvrir » rend l'accès à tous les biens : plus aucune liste.
  const unSeul = { autres: "ouvert", liste: { [cible.slug]: BLOQUE } };
  await page.evaluate(async ([n, biens]) => { const p = (await API.personnes()).personnes.find((q) => q.nom === n); remplacerAcces((await API.biensPersonne(p.id, p.biens, biens)).personne); rendre(); }, ["Mélanie Tappin", unSeul]);
  await ouvrirBiens("Mélanie Tappin");
  await page.click("#biens-tout");
  const ouvertTout = await enregistrerBiens();
  await page.click('.ac-carte:has-text("Mélanie Tappin") .ac-ouvrir');
  cas("« Tout ouvrir » envoie biens: null, et la personne ne parle plus de biens", memes(ouvertTout, { biens: null, biensAvant: unSeul })
    && (await personne("Mélanie Tappin")).biens === null && await page.locator(".ac-p .ac-bien").count() === 0);
  await page.click('[data-a="acces-retour"]');
  // Un bien bloqué ailleurs (un autre appareil, Alix) pendant que la fenêtre est ouverte (24.12.2026) : l'enregistrement
  // le rouvrait. La liste périmée est refusée, la fenêtre reprend le blocage et garde ce qui vient d'être choisi.
  const reglerAilleurs = (nom, slug, regle) => page.evaluate(async ([n, x, r]) => {
    const p = (await API.personnes()).personnes.find((q) => q.nom === n);
    const rep = await fetch(`/api/gestion/personnes/${p.id}/biens/${x}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ regle: r, regleAvant: regleDe(p.biens, x) }) });
    if (!rep.ok) throw new Error("réglage ailleurs : " + rep.status);
  }, [nom, slug, regle]);
  const bloquerAilleurs = (slug) => reglerAilleurs("Mélanie Tappin", slug, BLOQUE);
  const listeServeur = async () => Object.keys((await personne("Mélanie Tappin")).biens?.liste || {}).sort().join();
  const changes = async () => { await page.locator("#manque", { hasText: "Les biens ont changé entre-temps." }).waitFor({ timeout: 8000 }); await calme(); return page.textContent("#manque"); };
  // Les biens sous « Changés ailleurs », en tête de la liste.
  const ailleurs = () => page.evaluate(() => { const t = [...document.querySelectorAll("#biens-liste .biens-site")], i = t.findIndex((x) => x.textContent === "Changés ailleurs"), l = []; if (i !== 0) return "";
    for (let e = t[0].nextElementSibling; e && e.matches(".bien-l"); e = e.nextElementSibling) l.push(e.dataset.bien); return l.join(); });
  await page.click('.ac-carte:has-text("Mélanie Tappin") .ac-ouvrir');
  await page.click('.ac-p [data-a="acces-biens"]');
  await page.waitForSelector("#biens-liste");
  await bloquerAilleurs(second);
  await page.click(caseDe(troisieme));
  await page.fill("#biens-q", cible.titre);
  await page.click('#voile [data-a="biens-ok"]');
  cas("Biens changés ailleurs : la fenêtre le dit, dans la fenêtre, et reste ouverte", (await changes()) === "Les biens ont changé entre-temps.\nVérifiez, puis enregistrez."
    && (await page.textContent("#f-titre")) === "Biens" && await page.evaluate(() => document.querySelector("#toast").hidden));
  await capture("biens-changes-ailleurs");
  cas("…le bien bloqué ailleurs passe en tête, décoché ; celui qu'on vient de décocher l'est toujours", (await ailleurs()) === second && !(await ouvert(second)) && !(await ouvert(troisieme))
    && (await comptes()) === compte(2) && (await page.inputValue("#biens-q")) === "" && (await montres()).length === tous.length, await ailleurs());
  cas("…rien n'est écrit : le serveur garde le blocage", (await listeServeur()) === second);
  await page.click('#voile [data-a="biens-ok"]');
  await toast("Biens enregistrés");
  cas("Enregistrer de nouveau écrit les deux blocages", (await listeServeur()) === [second, troisieme].sort().join());
  // « Tout ouvrir » ne lève pas un blocage que la fenêtre n'a pas encore montré.
  await page.click('.ac-p [data-a="acces-biens"]');
  await page.waitForSelector("#biens-liste");
  await bloquerAilleurs(cible.slug);
  await page.click("#biens-tout");
  await page.click('#voile [data-a="biens-ok"]');
  await changes();
  cas("« Tout ouvrir » sur une liste périmée : le bien bloqué ailleurs reste bloqué, les autres s'ouvrent", !(await ouvert(cible.slug)) && (await ailleurs()) === cible.slug && (await comptes()) === compte(1));
  await page.click('#voile [data-a="annuler-fen"]');
  cas("Annuler : la page de la personne montre les biens du serveur", (await listeServeur()) === [cible.slug, second, troisieme].sort().join()
    && (await page.textContent(".ac-p")).includes(`${tous.length - 3} biens ouverts sur ${tous.length}`));
  // Deux Entrée d'affilée sur Enregistrer : la seconde renvoyait la liste périmée avec les biens relus, et le serveur l'acceptait.
  await page.click('.ac-p [data-a="acces-biens"]');
  await page.waitForSelector("#biens-liste");
  const quatrieme = tous.find((x) => ![cible.slug, second, troisieme].includes(x));
  await bloquerAilleurs(quatrieme);
  await page.click(caseDe(second));
  const lent = async (route) => { if (route.request().method() === "PUT") await new Promise((r) => setTimeout(r, 400)); return route.continue(); };
  await page.route(/\/api\/gestion\/personnes\/[0-9a-f]{12}$/, lent);
  envois.length = 0;
  await page.focus('#voile [data-a="biens-ok"]');
  await page.keyboard.press("Enter"); await page.keyboard.press("Enter");
  await changes();
  await page.unroute(/\/api\/gestion\/personnes\/[0-9a-f]{12}$/, lent);
  cas("deux Entrée sur Enregistrer : un seul envoi, le bien bloqué ailleurs le reste", envois.filter((e) => /^\/personnes\/[0-9a-f]{12}$/.test(e.chemin)).length === 1
    && (await listeServeur()) === [cible.slug, second, troisieme, quatrieme].sort().join() && (await page.textContent("#f-titre")) === "Biens", await listeServeur());
  // Au clavier : Espace coche, et le focus reste sur la case après le dessin de la liste.
  await page.focus("#biens-tout");
  await page.keyboard.press("Space");
  const focusTout = await page.evaluate(() => document.activeElement.id);
  await page.focus(caseDe(second)); await page.keyboard.press("Space");
  cas("au clavier, Espace règle la case et le focus y reste", focusTout === "biens-tout" && !(await ouvert(second)) && await page.evaluate((x) => document.activeElement.dataset.k === x, second));
  await page.evaluate(() => { fermer(); });
  const reposes = await page.evaluate((B) => {
    const M = { ...B, carte: "masquee" }, un = (r) => ({ autres: "ouvert", liste: { a: r } }), tous = { autres: B, liste: {} };
    // geste : ce qu'on fait dans la fenêtre ouverte sur « avant », qui montre a, b et c ; relus : ce que le serveur rend ensuite.
    const etat = (avant) => ({ avant, autres: avant?.autres ?? "ouvert", liste: { ...avant?.liste }, commun: B, propres: {} });
    const net = ({ autres, liste }) => ({ autres, liste });
    const poser = (avant, relus, geste) => { const e = etat(avant); geste(e); reposerBiens(e, relus); return net(e); };
    const tout = (v) => (e) => reglerTout(e, v, ["a", "b", "c"], ["archive"]), bien = (k, r) => (e) => poserRegle(e, k, r);
    const seul = (avant, geste) => { const e = etat(avant); geste(e); return net(e); };
    return [
      ["tout bloqué ailleurs : le reste suit, le bien réglé ici garde son réglage", poser(null, tous, bien("c", M)), { autres: B, liste: { c: M } }],
      ["un bien bloqué autrement ailleurs et rouvert ici reste bloqué", poser(un(B), { autres: "ouvert", liste: { a: M, b: B } }, bien("a", "ouvert")), { autres: "ouvert", liste: { a: M, b: B } }],
      ["un bien rouvert ailleurs et durci ici garde le blocage", poser(un(B), null, bien("a", M)), un(M)],
      ["un bien rouvert ailleurs reste ouvert si on n'y a pas touché", poser(un(B), null, bien("c", B)), { autres: "ouvert", liste: { c: B } }],
      ["tout bloquer ne ramène pas une carte masquée ailleurs", poser(null, un(M), tout(false)), { autres: B, liste: { a: M } }],
      ["tout bloquer tient quand tout a été ouvert ailleurs", poser({ autres: B, liste: { c: "ouvert" } }, null, tout(false)), tous],
      ["« Tout ouvrir » ne lève pas le blocage d'un bien que la fenêtre ne connaît pas", poser(tous, { autres: B, liste: { inconnu: M } }, tout(true)), { autres: "ouvert", liste: { archive: B, inconnu: M } }],
      ["« Tout ouvrir » garde le blocage d'un bien archivé, que la fenêtre ne montre pas", seul({ autres: "ouvert", liste: { a: B, archive: M } }, tout(true)), { autres: "ouvert", liste: { archive: M } }],
      ["« Tout ouvrir » garde aussi le blocage d'un bien archivé qui suivait les autres", seul(tous, tout(true)), { autres: "ouvert", liste: { archive: B } }],
      ["tout bloqué puis rouvert, un bien archivé qui était ouvert le reste", seul(null, (e) => { tout(false)(e); tout(true)(e); }), { autres: "ouvert", liste: {} }],
      ["tout bloquer n'ouvre pas un bien archivé", seul({ autres: "ouvert", liste: { archive: M } }, tout(false)), { autres: B, liste: { archive: M } }],
      ["les réglages communs sont ceux du plus grand nombre de biens bloqués", communDe({ autres: "ouvert", liste: { a: M, b: M, c: B } }, ["a", "b", "c"]), M],
      ["à égalité, le blocage habituel", communDe({ autres: "ouvert", liste: { a: M, b: B } }, ["a", "b", "c"]), B],
    ].map(([nom, vu, voulu]) => [nom, JSON.stringify(vu), JSON.stringify(voulu)]);
  }, BLOQUE);
  for (const [nom, vu, voulu] of reposes) cas(nom, vu === voulu, vu);
  await page.click('[data-a="acces-retour"]');
  // Pour la question : Mélanie bloque tout, Visiteur bloque un seul bien (ses autres restent ouverts).
  await ouvrirBiens("Mélanie Tappin");
  await page.click("#biens-tout"); await page.click("#biens-tout");
  await enregistrerBiens();
  await ouvrirBiens("Visiteur");
  await page.click(caseDe(second));
  await enregistrerBiens();
  const creerBien = async (titre) => {
    await page.evaluate(() => { A["aller-site"]("geneve"); });
    await page.click('.filtres [data-a="creer"]');
    await page.fill("#ch-commune", "Vandœuvres");
    await page.click('#sugg .sugg[data-a="choisir-lieu"]');
    await page.click("#form-ok");
    await page.click("#ch-type-bouton");
    await page.click('.menu-deroulant .sugg[data-valeur="Villa"]');
    await page.fill("#ch-montant", "7200000");
    await page.click("#form-ok");
    await page.fill("#ch-titre", titre);
    await page.click("#ch-description");
    await page.keyboard.type("Un paragraphe.");
    await page.click("#form-ok");
    await page.click('[data-a="creer-ok"]');
    await page.click('[data-a="creer-confirme"]');
    await toast("Annonce créée");
    return page.evaluate((t) => BIENS.find((b) => b.titre === t).slug, titre);
  };
  const neuf = await creerBien("Villa des accès");
  await page.waitForSelector('#voile [data-a="nouveau-ok"]');
  cas("la question vient une fois le message « Annonce créée » fermé : il ne couvre pas ses boutons", await page.evaluate(() => document.querySelector("#toast").hidden));
  const question = await page.evaluate(() => [...document.querySelectorAll("#voile .biens-liste label")].map((l) => [l.textContent, l.querySelector("input").checked]));
  cas("à la création, la question vient pour chaque accès qui a une liste", (await page.textContent("#f-titre")) === "Accès à ce bien" && question.length === 2
    && JSON.stringify(question.sort()) === JSON.stringify([["Mélanie Tappin", false], ["Visiteur", true]]));
  cas("…avec « Plus tard » et « Enregistrer »", (await page.textContent('#voile [data-a="annuler-fen"]')) === "Plus tard" && await page.locator('#voile [data-a="nouveau-ok"]').count() === 1);
  await page.check('#voile label:has-text("Mélanie Tappin") input');
  envois.length = 0;
  await page.click('#voile [data-a="nouveau-ok"]');
  await toast("Accès enregistrés");
  const parBien = envois.filter((e) => e.chemin.endsWith("/biens/" + neuf));
  cas("Enregistrer n'envoie que le choix changé, avec la règle lue", JSON.stringify(parBien.map((e) => e.corps)) === JSON.stringify([{ regle: "ouvert", regleAvant: BLOQUE }]), JSON.stringify(parBien.map((e) => e.corps)));
  cas("le serveur l'ouvre à Mélanie, qui garde le reste bloqué", await page.evaluate((x) => API.personnes().then((r) => { const p = r.personnes.find((q) => q.nom === "Mélanie Tappin"); return p.biens.liste[x] === "ouvert" && p.biens.autres.carte === "cadenas"; }), neuf));
  // La question restée ouverte pendant qu'un autre appareil ou Alix règle ce bien (24.12.2026) : enregistrer sans toucher
  // au choix d'une personne le rouvrait, ou ramenait sa carte masquée au cadenas.
  const poserQuestion = async () => { await page.evaluate((x) => { questionNouveauBien(bienDe(x)); }, neuf); await page.waitForSelector('#voile [data-a="nouveau-ok"]'); envois.length = 0; };
  const choisir = (nom, ouvert) => page.setChecked(`#voile label:has-text("${nom}") input`, ouvert);
  const choisi = (nom) => page.isChecked(`#voile label:has-text("${nom}") input`);
  const enPlace = async (nom) => JSON.stringify((await personne(nom)).biens.liste[neuf]);
  const reglesParties = () => envois.filter((e) => e.chemin.endsWith("/biens/" + neuf)).length;
  await calme();
  await poserQuestion();
  await reglerAilleurs("Visiteur", neuf, MASQUEE);
  envois.length = 0;
  await choisir("Mélanie Tappin", false);
  await page.click('#voile [data-a="nouveau-ok"]');
  await toast("Les biens ont changé entre-temps. Vérifiez, puis enregistrez."); await calme();
  cas("un bien bloqué ailleurs, question ouverte : elle le dit et le montre bloqué, sans rien envoyer", reglesParties() === 0
    && !(await choisi("Visiteur")) && !(await choisi("Mélanie Tappin")));
  await page.click('#voile [data-a="nouveau-ok"]');
  await toast("Accès enregistrés"); await calme();
  cas("…enregistrer de nouveau le laisse bloqué et n'envoie que le choix changé", (await enPlace("Visiteur")) === JSON.stringify(MASQUEE) && reglesParties() === 1, await enPlace("Visiteur"));
  // Une règle changée sans que le choix affiché change (cadenas, puis carte masquée) n'arrête pas l'enregistrement.
  await poserQuestion();
  await reglerAilleurs("Visiteur", neuf, BLOQUE);
  await page.click('#voile [data-a="nouveau-ok"]');
  await toast("Accès enregistrés"); await calme();
  cas("bloqué autrement ailleurs : l'écran ne change pas, la question se ferme et garde ce blocage", (await enPlace("Visiteur")) === JSON.stringify(BLOQUE) && await page.evaluate(() => document.querySelector("#voile").hidden));
  await reglerAilleurs("Visiteur", neuf, MASQUEE);
  await poserQuestion();
  await page.click('#voile [data-a="nouveau-ok"]');
  await page.waitForSelector("#voile", { state: "hidden" }); await calme();
  cas("enregistrer sans rien toucher n'envoie rien : la carte masquée le reste", (await enPlace("Visiteur")) === JSON.stringify(MASQUEE) && reglesParties() === 0, await enPlace("Visiteur"));
  // Un blocage laissé tel quel a besoin de sa vignette floue : sans elle, la carte n'a plus d'image sur le site.
  const illustre = await page.evaluate(() => { FLOUS.clear(); return BIENS.find((b) => b.site === "geneve" && !["privee", "archivee"].includes(b.statut) && NOM_IMAGE.test(nomImage(vignette(b)))).slug; });
  await reglerAilleurs("Mélanie Tappin", illustre, { ...BLOQUE, flou: true });
  await page.evaluate((x) => { questionNouveauBien(bienDe(x)); }, illustre); await page.waitForSelector('#voile [data-a="nouveau-ok"]'); envois.length = 0;
  await page.click('#voile [data-a="nouveau-ok"]');
  await toast("Accès enregistrés"); await calme();
  cas("« Bloqué » avec photo floutée, laissé tel quel : la vignette floue part, pas la règle", envois.some((e) => e.chemin === "/personnes/flous") && !envois.some((e) => e.chemin.endsWith("/biens/" + illustre)), JSON.stringify(envois.map((e) => e.chemin)));
  // Au clavier, un choix fait pendant l'envoi ne partirait pas : il ne s'affiche pas non plus.
  await poserQuestion();
  const pendant = await page.evaluate(() => {
    const autre = document.querySelector('#voile [data-a="nouveau-choix"]:not(:checked)');
    document.querySelector('#voile [data-a="nouveau-ok"]').click(); autre.click();
    return autre.checked;
  });
  await toast("Accès enregistrés"); await calme();
  cas("un choix fait pendant l'envoi est refusé à l'écran", pendant === false && reglesParties() === 0, String(pendant));
  // Réglé des deux côtés : refusé, la question reste ouverte et montre le blocage en place. Deux Entrée d'affilée n'y passent pas outre.
  await poserQuestion();
  await reglerAilleurs("Visiteur", neuf, BLOQUE);
  await choisir("Mélanie Tappin", true); await choisir("Visiteur", true);
  await page.focus('#voile [data-a="nouveau-ok"]');
  await page.keyboard.press("Enter"); await page.keyboard.press("Enter");
  const refusee = await toast("Les biens ont changé entre-temps. Vérifiez, puis enregistrez.").catch(() => false);
  await calme();
  cas("un bien réglé ailleurs et ici : la question le dit, reste ouverte et le montre bloqué", refusee && !(await page.evaluate(() => document.querySelector("#voile").hidden))
    && (await page.textContent("#f-titre")) === "Accès à ce bien" && !(await choisi("Visiteur")) && await choisi("Mélanie Tappin"));
  cas("…le serveur garde le blocage", (await enPlace("Visiteur")) === JSON.stringify(BLOQUE), await enPlace("Visiteur"));
  // Réglé ailleurs pendant l'envoi même, après la relecture : le serveur refuse, la question le montre.
  if (refusee) {
    await choisir("Visiteur", true);
    let reste = 1;
    const doubler = async (route) => {
      if (route.request().method() !== "PUT" || !reste--) return route.fallback();
      const rep = await route.fetch({ postData: JSON.stringify({ regle: MASQUEE, regleAvant: BLOQUE }) });
      return rep.ok() ? route.continue() : route.abort();
    };
    const visiteur = (await personne("Visiteur")).id;
    await page.route(`**/api/gestion/personnes/${visiteur}/biens/${neuf}`, doubler);
    await page.click('#voile [data-a="nouveau-ok"]');
    await toast("Les biens ont changé entre-temps. Vérifiez, puis enregistrez."); await calme();
    await page.unroute(`**/api/gestion/personnes/${visiteur}/biens/${neuf}`, doubler);
    cas("réglé ailleurs pendant l'envoi : refusé, la question reste ouverte et le montre bloqué", (await enPlace("Visiteur")) === JSON.stringify(MASQUEE) && !(await choisi("Visiteur")), await enPlace("Visiteur"));
    await choisir("Visiteur", true);
    await page.click('#voile [data-a="nouveau-ok"]');
    await toast("Accès enregistrés"); await calme();
  }
  cas("choisi de nouveau, il s'ouvre, et l'autre choix est gardé", (await enPlace("Visiteur")) === '"ouvert"' && (await enPlace("Mélanie Tappin")) === '"ouvert"');
  const plusTard = await creerBien("Villa remise à plus tard");
  await page.waitForSelector('#voile [data-a="nouveau-ok"]');
  envois.length = 0;
  await page.click('#voile [data-a="annuler-fen"]');
  cas("« Plus tard » ferme sans rien envoyer : le bien suit les autres", await page.evaluate(() => document.querySelector("#voile").hidden) && !envois.length
    && await page.evaluate((x) => API.personnes().then((r) => r.personnes.every((p) => !p.biens || !(x in p.biens.liste))), plusTard));
  // Les accès retrouvent leurs biens ouverts : la suite du parcours n'en dépend pas.
  for (const nom of ["Mélanie Tappin", "Visiteur"]) await page.evaluate((n) => API.personnes().then((r) => { const p = r.personnes.find((q) => q.nom === n); return API.biensPersonne(p.id, p.biens, null); }), nom);
  await page.evaluate(() => API.acces().then(lireAccesBiens));

  // L'espace Notes (étape 1 du plan Notes, Alix et WhatsApp, 14.12.2026) : la toile du bureau, contre le vrai serveur
  // des notes (gestion/notes.mjs) et sa base D1.
  console.log("L'espace Notes");
  const notesServeur = () => page.evaluate(() => API.notes().then((r) => r.notes));
  const appelNotes = (m, c, corps) => page.evaluate(async ([m, c, corps]) => { const r = await fetch("/api/gestion" + c, { method: m, headers: { "Content-Type": "application/json" }, body: corps ? JSON.stringify(corps) : undefined }); return { statut: r.status, ...(await r.json()) }; }, [m, c, corps]);
  // page.waitForFunction prend la promesse d'un prédicat asynchrone pour un succès, même si elle donne false : ces
  // attentes-ci interrogent le serveur depuis Node.
  const nAttendre = async (f, delai = 8000) => { for (const fin = Date.now() + delai; Date.now() < fin; await page.waitForTimeout(150)) if (await f()) return true; return false; };
  const nTexte = async (id) => (await appelNotes("GET", "/notes/" + id)).note;
  const avancerNote = async (id, ordre) => { await D1.prepare("UPDATE notes_sequence SET n = n + 1 WHERE id = 1").run(); await D1.prepare(ordre).bind(id).run(); };
  await page.goto(ADRESSE + "/gestion/");
  await pret();
  cas("Notes dans le menu, après les Contacts", await page.evaluate(() => { const b = [...document.querySelectorAll("#nav button")]; const i = b.findIndex((x) => x.dataset.v === "notes"); return i > b.findIndex((x) => x.dataset.v === "partenaires") && i < b.findIndex((x) => x.dataset.v === "alix"); }));
  await page.click('#nav [data-v="notes"]');
  await page.waitForSelector(".n-bureau");
  cas("l'écran Notes : sa recherche, « Nouvelle note », sans la recherche des biens", await page.locator('#n-q[placeholder="Rechercher dans les notes"]').isVisible()
    && (await page.textContent('[data-a="n-nouvelle"]')).trim() === "Nouvelle note" && await page.locator(".barre").isHidden());
  if (!(await notesServeur()).length) cas("sans note, la liste le dit", (await page.textContent("#n-liste")).includes("Aucune note"));
  cas("trois colonnes : les dossiers, la liste, la note", await page.locator("#n-nav").isVisible() && await page.locator("#n-liste").isVisible() && await page.locator("#n-note").isVisible()
    && (await page.textContent('#n-nav [data-a="n-dossier"][data-v="tout"]')).includes("Toutes les notes") && (await page.textContent('#n-nav [data-a="n-dossier"][data-v="corb"]')).includes("Corbeille"));
  const nBien = await page.evaluate(() => BIENS.find((b) => b.statut !== "archivee"));
  await page.click('[data-a="n-nouvelle"]');
  await page.keyboard.type("Visite samedi");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Rappeler pour @" + nBien.titre.split(" ")[0]);
  await page.waitForSelector('.n-sugg-liste[aria-label="Lier un bien ou un client"] .n-sugg');
  cas("@ ouvre la liste des biens et des clients", (await page.textContent(".n-sugg-liste")).includes(nBien.titre.split(" ")[0]));
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelectorAll("#n-liste .n-ln").length && !document.querySelector("#n-texte"));
  await nAttendre(async () => (await notesServeur()).some((n) => n.texte.startsWith("Visite samedi") && n.texte.includes("@[bien:")));
  await page.waitForFunction(() => ESPACE_NOTES.choix && ESPACE_NOTES.choix !== "neuve", null, { timeout: 8000 });
  let nNote = (await notesServeur()).find((n) => n.texte.startsWith("Visite samedi"));
  const nBienLie = nNote.texte.match(/@\[bien:([^\]]+)\]/);
  cas("le texte part avec le marqueur du bien, et le lien suit", !!nBienLie && nNote.liens.some((l) => l.genre === "bien" && l.cible === nBienLie[1]));
  const nLigne = (id) => `#n-liste [data-carte="${id}"]`, nCarte = nLigne(nNote.id);
  await page.waitForSelector(nCarte);
  cas("la note neuve est ouverte à droite, sa ligne allumée dans la liste", await page.evaluate((id) => ESPACE_NOTES.choix === id, nNote.id) && (await page.getAttribute(nCarte, "aria-current")) === "true");
  cas("la note montre le nom du bien, jamais le marqueur", await page.evaluate((slug) => { const t = document.querySelector("#n-note").innerText; return t.includes("@" + bienDe(slug).titre) && !t.includes("@["); }, nBienLie[1]));
  // L'épingle et le rappel, depuis la barre de la note ouverte.
  await page.click('#n-note [data-a="n-panneau"][data-v="plus"]');
  await page.click('#n-calque [data-a="n-epingler"]');
  await page.waitForFunction((id) => API.notes().then((r) => r.notes.find((n) => n.id === id).epinglee_le), nNote.id, { timeout: 8000 });
  await page.waitForSelector(nCarte + ' [aria-label="Épinglée"]');
  cas("« Épingler » : la note épinglée passe en tête, sous « Épinglées »", (await notesServeur())[0].id === nNote.id
    && await page.evaluate((c) => { const s = document.querySelector("#n-liste .n-sec"); return s.querySelector(".n-sec-t")?.textContent === "Épinglées" && !!s.querySelector(c); }, nCarte));
  await page.click('#n-note [data-a="n-panneau"][data-v="rappel"]');
  cas("le rappel : « Me rappeler » et ses quatre choix, puis « Choisir une date »", (await page.textContent("#n-calque .n-pop")).replace(/\s+/g, " ").includes("Dans 1 heure")
    && (await page.textContent("#n-calque .n-pop")).includes("Lundi matin") && (await page.textContent("#n-calque .n-pop")).includes("Choisir une date"));
  cas("le panneau se pose sous son bouton, dans la fenêtre", await page.evaluate(() => {
    const rb = document.querySelector('#n-note [data-a="n-panneau"][data-v="rappel"]').getBoundingClientRect(), rp = document.querySelector("#n-calque .n-pop").getBoundingClientRect();
    return rp.top >= rb.bottom && rp.left >= 0 && rp.right <= innerWidth && rp.bottom <= innerHeight;
  }));
  await page.click('#n-calque [data-a="n-rappel-choix"][data-v="2"]');
  await page.locator(".n-toast", { hasText: "Rappel : demain 09:00" }).waitFor({ timeout: 8000 });
  nNote = (await notesServeur()).find((n) => n.id === nNote.id);
  const nDemain9 = new Date(); nDemain9.setDate(nDemain9.getDate() + 1); nDemain9.setHours(9, 0, 0, 0);
  cas("« Demain matin » : le rappel est réglé à 9 h, la puce le dit", nNote.rappel && Date.parse(nNote.rappel.le) === nDemain9.getTime()
    && (await page.textContent("#n-note .n-p-rappel")).trim() === "Demain 09:00");
  cas("la note avec rappel compte dans « Avec rappel »", (await page.textContent('#n-nav [data-v="rappel"] .nb')) === String(await page.evaluate(() => ESPACE_NOTES.liste.filter((n) => n.rappel).length)));
  await page.click("#n-note .n-p-rappel");
  // La page relit les notes chaque seconde : coupée, cette relecture ne fait pas le travail du geste à sa place.
  const nSansRelecture = (u) => u.searchParams.has("depuis");
  await page.route(nSansRelecture, (r) => r.abort());
  await page.click('#n-calque [data-a="n-rappel-retirer"]');
  await page.waitForFunction((id) => API.notes().then((r) => !r.notes.find((n) => n.id === id).rappel), nNote.id, { timeout: 8000 });
  cas("« Retirer le rappel » l'enlève", await parti("#n-note .n-p-rappel"));
  await page.unroute(nSansRelecture);
  // Une note écrite ailleurs juste avant une écriture de l'écran : la relecture la trouve quand même (la rev ne suit
  // que la relecture, jamais la réponse d'une écriture).
  await page.route(nSansRelecture, (r) => r.abort());
  const nPendant = await appelNotes("POST", "/notes", { texte: "Écrite pendant un envoi" });
  await page.evaluate((id) => A["n-epingler"](id), nNote.id);
  await page.waitForFunction((id) => !ESPACE_NOTES.liste.find((n) => n.id === id).epinglee_le, nNote.id, { timeout: 8000 });
  await page.unroute(nSansRelecture);
  cas("une note écrite ailleurs avant une écriture de l'écran paraît quand même", await page.waitForSelector(nLigne(nPendant.note.id), { timeout: 5000 }).then(() => true, () => false));
  // Une note neuve : ce que Greg tape pendant sa création (POST retenu) part aussi, la file des envois ne se bloque pas.
  let nLacher, nEnVol;
  const nRetenu = new Promise((ok) => { nLacher = ok; }), nPostParti = new Promise((ok) => { nEnVol = ok; });
  const nCreation = (u) => u.pathname === "/api/gestion/notes";
  await page.route(nCreation, async (r) => { if (r.request().method() === "POST") { nEnVol(); await nRetenu; } await r.continue(); });
  await page.click('[data-a="n-nouvelle"]');
  await page.keyboard.type("Neuve en vol");
  await nPostParti;
  await page.keyboard.press("Enter");
  await page.keyboard.type("Tapé pendant la création");
  nLacher();
  cas("note neuve : ce qui est tapé pendant sa création part aussi", await nAttendre(async () => (await notesServeur()).some((n) => n.texte === "Neuve en vol\nTapé pendant la création")));
  await page.unroute(nCreation);
  await page.keyboard.type(" puis encore");
  await page.keyboard.press("Escape");
  cas("…et la file des envois continue après", await nAttendre(async () => (await notesServeur()).some((n) => n.texte === "Neuve en vol\nTapé pendant la création puis encore")));
  // La relecture chaque seconde : une note écrite ailleurs (Alix, un autre onglet) paraît sans rien toucher.
  const nAilleurs = await appelNotes("POST", "/notes", { texte: "Écrite nAilleurs\nPar un autre onglet" });
  await page.waitForSelector(nLigne(nAilleurs.note.id), { timeout: 5000 });
  cas("une note écrite ailleurs paraît d'elle-même, en moins de cinq secondes", true);
  // La marque d'Alix : une note créée depuis un vocal, puis complétée.
  await avancerNote(nAilleurs.note.id, "UPDATE notes SET origine = 'whatsapp_vocal', rev = (SELECT n FROM notes_sequence WHERE id = 1) WHERE id = ?1");
  await page.waitForFunction((id) => ESPACE_NOTES.liste.find((n) => n.id === id)?.origine === "whatsapp_vocal", nAilleurs.note.id, { timeout: 5000 });
  await page.click(nLigne(nAilleurs.note.id));
  await page.waitForSelector("#n-note .n-orig", { timeout: 5000 });
  cas("une note créée par Alix porte au-dessus de son titre la bande qui dit d'où elle vient", (await page.textContent("#n-note .n-orig")).includes("Créée par Alix depuis un vocal WhatsApp")
    && await page.evaluate(() => { const o = document.querySelector("#n-note .n-orig"), t = document.querySelector("#n-note .n-titre, #n-note .n-lecture, #n-note #n-texte"); return !!t && !!(o.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING); }));
  // Ce qu'un visiteur a dit de sa recherche, transmis par Alix : pas la marque d'Alix.
  const nVisiteur = await appelNotes("POST", "/notes", { texte: "Vue lac" });
  await avancerNote(nVisiteur.note.id, "UPDATE notes SET origine = 'whatsapp_texte', auteur = 'visiteur', texte = 'Vue lac, dit par un visiteur', rev = (SELECT n FROM notes_sequence WHERE id = 1) WHERE id = ?1");
  await page.waitForFunction((id) => document.querySelector(`#n-liste [data-carte="${id}"]`)?.textContent.includes("dit par un visiteur"), nVisiteur.note.id, { timeout: 5000 });
  await page.click(nLigne(nVisiteur.note.id));
  await page.waitForFunction(() => document.querySelector("#n-note #n-titre")?.value.includes("dit par un visiteur"));
  cas("une note d'auteur visiteur ne porte pas la marque d'Alix", (await page.locator("#n-note .n-orig").count()) === 0);
  await appelNotes("POST", `/notes/${nVisiteur.note.id}/corbeille`);
  await appelNotes("DELETE", `/notes/${nVisiteur.note.id}`);
  await page.waitForSelector(nLigne(nVisiteur.note.id), { state: "detached", timeout: 5000 });
  await page.click(nLigne(nAilleurs.note.id));
  await avancerNote(nAilleurs.note.id, "INSERT INTO notes_ajouts (note, texte, cle, cree_le, rev) VALUES (?1, 'Les plans arrivent jeudi.', 'essai-ajout', '2026-12-14T00:01:00Z', (SELECT n FROM notes_sequence WHERE id = 1))");
  await D1.prepare("UPDATE notes SET rev = (SELECT n FROM notes_sequence WHERE id = 1) WHERE id = ?1").bind(nAilleurs.note.id).run();
  await page.waitForFunction(() => /1 ajout/.test(document.querySelector("#n-note .n-orig")?.textContent || ""), null, { timeout: 5000 });
  cas("ce qu'Alix ajoute se compte dans la bande, replié", (await page.locator("#n-note .n-ajout").count()) === 0
    && (await page.getAttribute("#n-note .n-orig-tete", "aria-expanded")) === "false");
  await page.click("#n-note .n-orig-tete");
  await page.waitForSelector("#n-note .n-ajout");
  cas("la bande dépliée montre « Ajouts d’Alix », chaque ajout avec sa provenance et l'heure", (await page.textContent("#n-note .n-orig")).includes("Ajouts d’Alix")
    && /(Alix|Vocal WhatsApp|Message WhatsApp)[\s\S]*à \d\d:\d\d/.test(await page.textContent("#n-note .n-ajout")) && (await page.textContent("#n-note .n-ajout")).includes("Les plans arrivent jeudi.")
    && (await page.getAttribute("#n-note .n-orig-tete", "aria-expanded")) === "true");
  await page.click("#n-note .n-orig-tete");
  cas("…et se replie", (await page.locator("#n-note .n-ajout").count()) === 0);
  // Le conflit (409) : la note change ailleurs pendant que Greg écrit ; rien de ce qu'il tape ne se perd.
  await page.click(nCarte);
  await page.click("#n-note .n-lecture");
  await page.waitForSelector("#n-texte");
  nNote = (await notesServeur()).find((n) => n.id === nNote.id);
  await appelNotes("PUT", "/notes/" + nNote.id, { texte: "Visite samedi\nChangée nAilleurs", version: nNote.version });
  await page.locator("#n-texte").press("End");
  await page.keyboard.type(" et le notaire");
  await page.waitForSelector("#n-note .n-conflit", { timeout: 8000 });
  cas("409 : la note à jour s'affiche, le texte de Greg reste dans l'éditeur", (await page.textContent("#n-note .n-conflit")).includes("Changée nAilleurs")
    && (await page.inputValue("#n-texte")).endsWith(" et le notaire"));
  await page.keyboard.press("Escape");
  await page.waitForFunction((id) => API.notes().then((r) => r.notes.find((n) => n.id === id).texte.endsWith(" et le notaire")), nNote.id, { timeout: 8000 });
  cas("…et ce qu'il a écrit part au serveur avec la bonne version", true);
  // La corbeille : y mettre, annuler, remettre, effacer pour de bon.
  const nbCorb = () => page.evaluate(() => +document.querySelector('#n-nav [data-v="corb"] .nb').textContent);
  await page.click(nLigne(nAilleurs.note.id));
  await page.click('#n-note [data-a="n-panneau"][data-v="plus"]');
  await page.click('#n-calque [data-a="n-supprimer"]');
  await page.locator(".n-toast", { hasText: "Note mise à la corbeille" }).waitFor({ timeout: 8000 });
  cas("« Mettre à la corbeille » : la note quitte la liste, « Corbeille » la compte, avec « Annuler »", await page.locator('.n-toast [data-a="n-toast-annuler"]').isVisible()
    && await page.locator(nLigne(nAilleurs.note.id)).count() === 0 && (await nbCorb()) === (await page.evaluate(() => ESPACE_NOTES.corbeille.length)) && (await nbCorb()) >= 1);
  await page.click('.n-toast [data-a="n-toast-annuler"]');
  await page.waitForSelector(nLigne(nAilleurs.note.id), { timeout: 8000 });
  cas("« Annuler » la remet dans la liste", true);
  await page.click(nLigne(nAilleurs.note.id));
  await page.click('#n-note [data-a="n-panneau"][data-v="plus"]');
  await page.click('#n-calque [data-a="n-supprimer"]');
  await page.waitForFunction((id) => ESPACE_NOTES.corbeille.some((n) => n.id === id), nAilleurs.note.id, { timeout: 8000 });
  await page.click('#n-nav [data-a="n-dossier"][data-v="corb"]');
  cas("le dossier « Corbeille » liste la note et dit le délai de 30 jours", (await page.textContent("#n-liste")).includes("Écrite nAilleurs")
    && (await page.textContent(".n-col-liste")).includes("Les notes restent 30 jours dans la corbeille, puis elles sont supprimées."));
  await page.click(nLigne(nAilleurs.note.id));
  cas("une note de la corbeille : « Dans la corbeille depuis le … », « Remettre » et « Supprimer pour de bon »", /Dans la corbeille depuis le \d\d\.\d\d\.\d{4}\./.test(await page.textContent("#n-note .n-bandeau-c"))
    && await page.locator('#n-note [data-a="n-remettre"]').isVisible() && (await page.textContent('#n-note [data-a="n-effacer"]')).trim() === "Supprimer pour de bon");
  await page.click('#n-note [data-a="n-remettre"]');
  await page.locator(".n-toast", { hasText: "Note remise" }).waitFor({ timeout: 8000 });
  cas("« Remettre » la rend", !(await notesServeur()).find((n) => n.id === nAilleurs.note.id).supprimee_le && await page.locator(nLigne(nAilleurs.note.id)).count() === 0);
  await appelNotes("POST", "/notes/" + nAilleurs.note.id + "/corbeille");
  await page.waitForSelector(nLigne(nAilleurs.note.id), { timeout: 5000 });
  await page.click(nLigne(nAilleurs.note.id));
  await page.route(nSansRelecture, (r) => r.abort());
  await page.click('#n-note [data-a="n-effacer"]');
  await page.waitForFunction((id) => fetch("/api/gestion/notes/" + id).then((r) => r.status === 404), nAilleurs.note.id, { timeout: 8000 });
  cas("« Supprimer pour de bon » l'efface du serveur", await parti(nLigne(nAilleurs.note.id)));
  await page.unroute(nSansRelecture);
  await page.click('#n-nav [data-a="n-dossier"][data-v="tout"]');
  // « Mettre à la corbeille » pendant l'écriture : le texte tapé part d'abord, la note va à la corbeille telle que Greg l'a laissée.
  const nVite = (await appelNotes("POST", "/notes", { texte: "Jetée vite\nAvant" })).note.id;
  await page.waitForSelector(nLigne(nVite), { timeout: 5000 });
  await page.click(nLigne(nVite));
  await page.click("#n-note .n-lecture");
  await page.waitForSelector("#n-texte");
  await page.locator("#n-texte").press("End");
  await page.keyboard.type(" et après");
  await page.click('#n-note [data-a="n-panneau"][data-v="plus"]');
  await page.click('#n-calque [data-a="n-supprimer"]');
  cas("« Mettre à la corbeille » pendant l'écriture : le texte tapé part avant la corbeille", await nAttendre(async () => { const n = await nTexte(nVite); return !!n.supprimee_le && n.texte === "Jetée vite\nAvant et après"; }));
  // Mise à la corbeille ailleurs pendant que Greg écrit (plan, section 5) : la note reste ouverte, le texte part, puis
  // elle retourne à la corbeille quand Greg la quitte, avec « Annuler ».
  const nJetee = (await appelNotes("POST", "/notes", { texte: "Jetée ailleurs\nPremière ligne" })).note.id;
  await page.waitForSelector(nLigne(nJetee), { timeout: 5000 });
  await page.click(nLigne(nJetee));
  await page.click("#n-note .n-lecture");
  await page.waitForSelector("#n-texte");
  await appelNotes("POST", "/notes/" + nJetee + "/corbeille");
  await page.locator("#n-texte").press("End");
  await page.keyboard.type(" et la suite");
  const nPartie = await nAttendre(async () => { const n = await nTexte(nJetee); return n.texte.endsWith(" et la suite") && !n.supprimee_le; });
  cas("mise à la corbeille ailleurs pendant l'écriture : la note reste ouverte, le texte part", nPartie && await page.locator("#n-note #n-texte").count() === 1);
  await page.keyboard.press("Escape");
  await page.click(nCarte);
  await page.locator(".n-toast", { hasText: "Note mise à la corbeille" }).waitFor({ timeout: 8000 });
  cas("…puis elle retourne à la corbeille quand Greg en ouvre une autre, avec « Annuler »", await page.locator('.n-toast [data-a="n-toast-annuler"]').isVisible()
    && await nAttendre(async () => !!(await nTexte(nJetee)).supprimee_le));
  // Le passage en arrière-plan : l'envoi en attente part en keepalive, il survit à la fermeture de l'onglet.
  await page.click("#n-note .n-lecture");
  await page.waitForSelector("#n-texte");
  await page.locator("#n-texte").press("End");
  await page.keyboard.type(" en partant");
  const nGarde = await page.evaluate(async () => {
    const vrai = window.fetch, vus = [];
    window.fetch = (u, o) => { if (String(u).startsWith("/api/gestion/notes/")) vus.push(!!(o && o.keepalive)); return vrai(u, o); };
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    // Les écritures partent l'une après l'autre : celle-ci attend la fin de la précédente.
    for (let i = 0; i < 60 && !vus.length; i++) await new Promise((ok) => setTimeout(ok, 50));
    await new Promise((ok) => setTimeout(ok, 50));
    delete document.visibilityState;
    window.fetch = vrai;
    return vus;
  });
  cas("passage en arrière-plan : le texte part en keepalive", nGarde.length === 1 && nGarde[0] === true && await nAttendre(async () => (await nTexte(nNote.id)).texte.endsWith(" en partant")));
  await page.keyboard.press("Escape");
  cas("ni point médian ni marqueur dans l'écran Notes", await page.evaluate(() => !/·|@\[/.test(document.querySelector("#vue").innerText)));
  await page.keyboard.press("Escape");
  await page.evaluate(() => A.aller("portefeuille"));

  console.log("Téléphone et iPad");
  for (const [nom, largeur, hauteur] of [["téléphone", 375, 812], ["iPad", 820, 1180]]) {
    await page.setViewportSize({ width: largeur, height: hauteur });
    await page.goto(ADRESSE + "/gestion/");
    await pret();
    const etat = await page.evaluate(() => ({ titre: document.querySelector("h1.titre-page").textContent.trim(),
      deborde: document.documentElement.scrollWidth > innerWidth, sites: getComputedStyle(document.querySelector(".villes")).display !== "none",
      bas: getComputedStyle(document.querySelector("#bas")).display !== "none" }));
    cas(`${nom} : Genève à l'arrivée, rien ne déborde, les sites et le menu du bas`, etat.titre === "Genève" && !etat.deborde && etat.sites && etat.bas);
    await page.click('.villes [data-v="marbella"]');
    cas(`${nom} : on passe à Marbella`, (await page.textContent("h1.titre-page")).trim() === "Marbella");
    await page.evaluate(() => A.aller("recherches"));
    const barre = await page.evaluate(() => ({ deborde: document.documentElement.scrollWidth > innerWidth,
      uneLigne: new Set([...document.querySelectorAll(".contacts-filtres button")].map((b) => b.offsetTop)).size === 1,
      filtres: document.querySelector(".contacts-filtres").getBoundingClientRect().width, liste: document.querySelector("#contacts-liste").getBoundingClientRect().width }));
    if (nom === "téléphone") {
      cas("téléphone : le tri dans une feuille « Trier », les filtres sur toute la largeur", await page.locator(".contacts-trier").isVisible()
        && !(await page.locator(".contacts-barre .deroulant").isVisible()) && barre.filtres >= barre.liste - 1 && barre.uneLigne && !barre.deborde);
      await page.click(".contacts-trier");
      await page.click("#voile .deroulant"); await page.click('.menu-deroulant .sugg[data-valeur="alpha"]');
      cas("téléphone : la feuille trie, et dit combien de contacts", (await page.evaluate(() => S.contacts.tri)) === "alpha" && /Afficher \d+ contacts?/.test(await page.textContent("#ct-ok")));
      await page.click("#ct-ok");
      await page.evaluate(() => { S.contacts.tri = "recent"; rendre(); });
    } else cas(`${nom} : le tri à côté des filtres, sur une ligne, rien ne déborde`, await page.locator(".contacts-barre .deroulant").isVisible() && barre.uneLigne && !barre.deborde);
  }

  cas("le portrait de Greg s'affiche", await page.waitForFunction(() => { const i = document.querySelector(".moi img"); return i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 }).then(() => true, () => false));
  cas("aucune erreur dans la page", !erreurs.length);
  // Une annonce en cours de modification survit à une page rechargée (batterie à plat, onglet fermé).
  const s1 = await page.evaluate(() => BIENS.find((b) => b.statut !== "archivee").slug);
  await page.evaluate((s) => { A.ouvrir(s); A.modifier(); }, s1);
  await page.click('#voile [data-a="partie-form"][data-v="textes"]');
  await page.fill("#ch-titre", "Titre gardé en brouillon");
  await page.waitForTimeout(1500);
  await page.reload(); await pret();
  await page.evaluate((s) => { A.ouvrir(s); A.modifier(); }, s1);
  await page.click('#voile [data-a="partie-form"][data-v="textes"]');
  cas("annonce : la saisie revient après une page rechargée", (await page.inputValue("#ch-titre")) === "Titre gardé en brouillon"
    && !(await page.evaluate(() => document.querySelector("#form-ok").disabled)));
  await page.click('#voile [data-a="annuler-fen"]');
  await page.click('#voile [data-a="abandonner"]');
  await page.evaluate(() => { A.modifier(); A["partie-form"]("textes"); });
  cas("annonce : « Abandonner » efface le brouillon", (await page.inputValue("#ch-titre")) !== "Titre gardé en brouillon");
  await page.click('#voile [data-a="annuler-fen"]');

  // « Se déconnecter » efface les brouillons de ce navigateur (poste partagé).
  await page.evaluate(() => A.aller("recherches"));
  await page.click('[data-a="recherche-form"]');
  await page.fill("#r-nom", "Brouillon partagé");
  await page.mouse.click(5, 5);
  const garde = await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")));
  await Promise.all([page.waitForURL(/connexion/), page.evaluate(() => A["deconnexion-ok"]())]);
  cas("se déconnecter efface les brouillons", garde && !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))));

  if (erreurs.length) console.log(erreurs.join("\n"));

  // Un client qui n'allume que biens et contacts (tâche 11 bis) : une copie du site avec son site.mjs et son index.html
  // (décision 11b.7), servie par sa copie du worker.
  console.log("Un client sans Match, Notes, Alix ni sites");
  const MODULES_ESSAI = ["biens", "contacts"];
  const copie = siteDeTest(SITE);
  // La copie s'efface même si un cas interrompt le parcours.
  try {
    const { CLIENT: clientEssai, SITE: siteEssai } = composer(lireClient("fourseasons"), "geneve");
    clientEssai.modules = MODULES_ESSAI;
    fs.writeFileSync(path.join(copie, "site.mjs"), `export const CLIENT = ${JSON.stringify(clientEssai)};\nexport const SITE = ${JSON.stringify(siteEssai)};\n`);
    fs.mkdirSync(path.join(copie, "gestion"), { recursive: true });
    fs.writeFileSync(path.join(copie, "gestion", "index.html"), indexAvecModules(fs.readFileSync(path.join(SITE, "gestion", "index.html"), "utf8"), MODULES_ESSAI));
    const workerEssai = (await import(pathToFileURL(path.join(copie, "_worker.js")))).default;
    const envEssai = { ...env, ASSETS: { fetch(requete) {
      const p = decodeURIComponent(new URL(requete.url).pathname);
      const f = path.join(copie, p.endsWith("/") ? p + "index.html" : p);
      return f.startsWith(copie) && fs.existsSync(f) && !fs.statSync(f).isDirectory() && !f.endsWith(".mjs")
        ? new Response(fs.readFileSync(f), { headers: { "content-type": TYPES[path.extname(f)] || "application/octet-stream" } }) : env.ASSETS.fetch(requete);
    } } };
    courant = { worker: workerEssai, env: envEssai };
    const page2 = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs2 = [];
    page2.on("pageerror", (e) => erreurs2.push(e.message));
    // Les photos des biens viennent de R2 en service ; le faux R2 de l'essai ne les a pas : leurs 404 ne comptent pas, ici
    // comme dans le parcours de Greg.
    page2.on("console", (m) => { if (m.type() === "error" && !/\/gestion\/images\//.test(m.location().url || "")) erreurs2.push(`${m.text()} ${m.location().url || ""}`); });
    await page2.goto(ADRESSE + "/gestion/connexion");
    await page2.fill('input[name="email"]', EMAIL);
    await page2.fill('input[name="pass"]', MDP);
    await Promise.all([page2.waitForURL(/\/gestion\/$/), page2.locator('#formulaire [type="submit"]').click()]);
    await page2.waitForFunction(() => typeof S !== "undefined" && S.pret && document.querySelectorAll(".carte, .liste-ligne, .vide").length > 0);
    await page2.waitForTimeout(500);
    const menu2 = await page2.evaluate(entreesDuMenu);
    cas("biens et contacts : ni Match, ni Notes, ni Alix, ni Accès dans le menu",
      !menu2.some((e) => /match|notes|fiches|alix|parametres|acces|Sites/.test(e)) && menu2.includes("aller partenaires") && menu2.includes("aller-site tous"));
    cas("biens et contacts : la barre du bas ne montre pas « Activité »", JSON.stringify(await page2.evaluate(entreesDuBas)) === JSON.stringify(["aller portefeuille", "aller recherches", "plus "]));
    cas("biens et contacts : ni Réglages des sites dans le pied", await page2.evaluate(() => document.querySelector('.rail-liens [data-a="reglages"]').hidden));
    cas("biens et contacts : les scripts des modules éteints ne sont pas chargés", await page2.evaluate(() => typeof vueMatch === "undefined" && typeof window.vueNotes === "undefined" && typeof vueAcces === "undefined"));
    await page2.evaluate(() => { A.ouvrir(BIENS.find((b) => b.statut === "enligne").slug); });
    cas("biens et contacts : la fiche d'un bien s'ouvre, sans « PDF ↓ » ni « Privée » ni panneau Notes",
      await page2.locator("#vue .f-haut").count() === 1 && await page2.locator("#pdf-bouton").count() === 0
      && await page2.locator('#vue [data-a="visi"][data-v="privee"]').count() === 0 && await page2.locator("#nf-panneau").count() === 0);
    await page2.evaluate(() => A.plus());
    const plus2 = await page2.locator("#voile").innerText();
    cas("biens et contacts : le menu « Plus » sans Match, Notes, Fiches PDF, Alix ni sites", !/Match|Notes|Fiches PDF|Alix|sites/.test(plus2) && plus2.includes("Se déconnecter"));
    await page2.evaluate(() => { fermer(); A.aller("notes"); });
    cas("biens et contacts : une vue éteinte ramène au portefeuille", await page2.evaluate(() => S.vue === "portefeuille"));
    await page2.evaluate(() => A.aller("recherches"));
    cas("biens et contacts : Contacts s'ouvre", await page2.evaluate(() => S.vue === "recherches") && await page2.locator("#vue").count() === 1);
    cas("biens et contacts : l'application s'ouvre sans erreur dans la console", !erreurs2.length || (console.log(erreurs2.join("\n")), false));
    await page2.close();
  } finally {
    courant = { worker, env };
    fs.rmSync(copie, { recursive: true, force: true });
  }

  // Alix en panneau (plan du 18.12.2026, lot 1) : le compte connecté entre dans la liste rangée dans R2 ; le bouton,
  // le panneau, l'envoi, la réponse, Échap, « Pas de réponse », puis le téléphone ; la liste vidée, plus rien.
  console.log("Alix en panneau");
  // Rien « À traiter » pendant les lots 1 et 2 (journal sans visiteur, aucun rappel) : le bouton reste « Alix ».
  traceAlix.actif = true;
  const LISTE_PANNEAU = "acces/alix-panneau-comptes.json";
  await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: ["gregory-lyonnet"] }));
  const page3 = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
  const erreurs3 = [];
  page3.on("pageerror", (e) => erreurs3.push(e.message));
  try {
    await page3.goto(ADRESSE + "/gestion/connexion");
    await page3.fill('input[name="email"]', EMAIL);
    await page3.fill('input[name="pass"]', MDP);
    await Promise.all([page3.waitForURL(/\/gestion\/$/), page3.locator('#formulaire [type="submit"]').click()]);
    await page3.waitForFunction(() => typeof S !== "undefined" && S.pret);
    // Fermé, le bouton se lit « Alix, nouveau message » quand une ligne « À traiter » attend (lot 3 ; ici, Match).
    const etoile = page3.getByRole("button", { name: /^Alix(, nouveau message)?$/ });
    await etoile.waitFor({ timeout: 5000 });
    cas("panneau : le bouton « Alix » est là, en haut à droite", await etoile.count() === 1
      && await page3.evaluate(() => { const r = document.getElementById("ax-bouton").getBoundingClientRect(); return r.right > innerWidth - 80 && r.top < 80; }));
    const avant = await page3.evaluate(() => document.getElementById("ax-bouton").getBoundingClientRect().toJSON());
    await etoile.click();
    await page3.waitForFunction(() => document.activeElement && document.activeElement.id === "ax-champ", null, { timeout: 3000 });
    cas("panneau : un clic l'ouvre et met le curseur dans le champ", await page3.getAttribute("#ax-bouton", "aria-expanded") === "true"
      && await page3.evaluate(() => document.activeElement.id === "ax-champ"));
    await page3.waitForTimeout(400);
    cas("panneau : 400 px, la gestion resserrée à côté, le bouton n'a pas bougé", await page3.evaluate((a) => {
      const p = document.getElementById("ax-panneau").getBoundingClientRect(), plan = document.getElementById("plan").getBoundingClientRect(), b = document.getElementById("ax-bouton").getBoundingClientRect();
      return Math.round(p.width) === 400 && plan.right <= p.left + 1 && Math.abs(b.left - a.left) < 1 && Math.abs(b.top - a.top) < 1;
    }, avant));
    await page3.locator(".ax-fil-in .ax-msg").nth(1).waitFor({ timeout: 3000 });
    cas("panneau : l'historique est lu à l'ouverture, avec « Hier »", await page3.locator(".ax-fil-in .ax-msg").count() === 2
      && (await page3.locator(".ax-fil-in .ax-jour").first().textContent()) === "Hier"
      && await page3.getAttribute(".ax-fil-in", "role") === "log" && await page3.getAttribute(".ax-fil-in", "aria-label") === "Conversation avec Alix");
    await page3.fill("#ax-champ", "Combien de biens à Cologny ?");
    await page3.keyboard.press("Enter");
    await page3.locator(".ax-msg.greg .ax-bulle", { hasText: "Combien de biens à Cologny ?" }).waitFor({ timeout: 2000 });
    cas("panneau : Entrée pose la bulle, puis les trois points", await page3.locator(".ax-ecrit").count() === 1 && await page3.inputValue("#ax-champ") === ""
      && (await page3.textContent(".ax-ecrit .ax-cache")) === "Alix écrit");
    await page3.waitForFunction((t) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].some((b) => b.textContent.replace(/\u00a0/g, " ") === t) && !document.querySelector(".ax-fil-in[aria-busy]"),
      conversationAlix.reponse, { timeout: 15000 });
    cas("panneau : la réponse de la porte s'écrit dans le fil, les points partis", await page3.locator(".ax-ecrit").count() === 0
      && conversationAlix.recus.at(-1)?.texte === "Combien de biens à Cologny ?" && conversationAlix.recus.at(-1)?.compte === "gregory-lyonnet");
    cas("panneau : après la réponse, le curseur revient au champ", await page3.evaluate(() => document.activeElement.id === "ax-champ"));
    // Les marques de WhatsApp qu'Alix écrit ne s'affichent pas (essai du 18.12.2026 : « *Essai Alix panneau* ») ; un
    // astérisque qui n'entoure pas de mot reste.
    const reponseAvant = conversationAlix.reponse;
    conversationAlix.reponse = "C'est fait, Greg : *Villa du lac* à _Cologny_ est à jour. 3 * 4 reste.";
    conversationAlix.id = 30;
    await page3.fill("#ax-champ", "Et la villa du lac ?");
    await page3.keyboard.press("Enter");
    const nette = "C'est fait, Greg : Villa du lac à Cologny est à jour. 3 * 4 reste.";
    const vue = await page3.waitForFunction((t) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].some((b) => b.textContent.replace(/\u00a0/g, " ") === t) && !document.querySelector(".ax-fil-in[aria-busy]"),
      nette, { timeout: 15000 }).then(() => true, () => false);
    cas("panneau : *gras* et _italique_ d'Alix s'affichent sans leurs marques", vue);
    conversationAlix.reponse = reponseAvant;
    delete conversationAlix.id;
    if (process.env.CAPTURES) await page3.screenshot({ path: path.join(process.env.CAPTURES, "alix-panneau-ordinateur.png") });
    await page3.keyboard.press("Escape");
    await page3.waitForTimeout(350);
    cas("panneau : Échap le ferme et rend le focus au bouton", await page3.getAttribute("#ax-bouton", "aria-expanded") === "false"
      && await page3.evaluate(() => document.activeElement.id === "ax-bouton" && !document.body.classList.contains("ax-ouvert")));
    conversationAlix.panne = true;
    await etoile.click();
    await page3.fill("#ax-champ", "Et à Vandœuvres ?");
    await page3.click(".ax-envoyer");
    await page3.locator(".ax-echec", { hasText: "Pas de réponse" }).waitFor({ timeout: 5000 });
    cas("panneau : une porte qui rend 503 donne « Pas de réponse » sous le message", await page3.locator(".ax-msg.greg .ax-echec").count() === 1
      && await page3.locator(".ax-ecrit").count() === 0);
    conversationAlix.panne = false;
    await page3.keyboard.press("Escape");

    // Le téléphone : le panneau au-dessus de la barre du bas, la gestion inerte ; la barre du bas le rabat.
    await page3.setViewportSize({ width: 390, height: 844 });
    await page3.waitForTimeout(200);
    await etoile.click();
    await page3.waitForTimeout(500);
    cas("390×844 : le panneau prend l'écran au-dessus de la barre du bas, la gestion inerte", await page3.evaluate(() => {
      const p = document.getElementById("ax-panneau").getBoundingClientRect(), bas = document.getElementById("bas").getBoundingClientRect();
      return Math.round(p.left) === 0 && Math.round(p.width) === 390 && Math.abs(p.bottom - bas.top) < 1 && document.getElementById("plan").inert;
    }));
    await page3.click("#ax-champ");
    await page3.fill("#ax-champ", "Combien de biens à Cologny ?");
    await page3.keyboard.press("Enter");
    await page3.waitForFunction((t) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].some((b) => b.textContent.replace(/\u00a0/g, " ") === t) && !document.querySelector(".ax-fil-in[aria-busy]"),
      conversationAlix.reponse, { timeout: 15000 });
    cas("390×844 : la question puis la réponse dans le fil", await page3.locator(".ax-msg.greg .ax-bulle", { hasText: "Combien de biens à Cologny ?" }).count() >= 1);
    if (process.env.CAPTURES) await page3.screenshot({ path: path.join(process.env.CAPTURES, "alix-panneau-telephone.png") });
    await page3.focus("#ax-champ");
    await page3.keyboard.press("Escape");
    await page3.waitForTimeout(450);
    cas("390×844 : Échap le ferme et rend le focus au bouton", await page3.evaluate(() => document.activeElement.id === "ax-bouton" && !document.getElementById("plan").inert));
    await etoile.click();
    await page3.waitForTimeout(450);
    conversationAlix.panne = true;
    await page3.fill("#ax-champ", "Et à Vandœuvres ?");
    await page3.click(".ax-envoyer");
    await page3.locator(".ax-echec", { hasText: "Pas de réponse" }).waitFor({ timeout: 5000 });
    cas("390×844 : une porte qui rend 503 donne « Pas de réponse »", await page3.locator(".ax-msg.greg .ax-echec").count() >= 1);
    conversationAlix.panne = false;
    await page3.click('#bas [data-v="recherches"]');
    await page3.waitForTimeout(450);
    cas("390×844 : un toucher dans la barre du bas rabat le panneau", await page3.getAttribute("#ax-bouton", "aria-expanded") === "false"
      && await page3.evaluate(() => S.vue === "recherches" && !document.getElementById("plan").inert));

    // La liste vidée : après rechargement, plus de bouton.
    await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: [] }));
    await page3.setViewportSize({ width: 1440, height: 900 });
    await page3.reload();
    await page3.waitForFunction(() => typeof S !== "undefined" && S.pret);
    await page3.waitForTimeout(600);
    cas("panneau : la liste vidée, aucun bouton « Alix » après rechargement", await page3.locator("#ax-bouton").count() === 0
      && await page3.evaluate(() => typeof window.AlixPanneau === "undefined" && !document.querySelector('link[href="app/alix.css"]')));
    cas("panneau : sans erreur dans la console", !erreurs3.length || (console.log(erreurs3.join("\n")), false));
  } finally {
    R2.objets.delete(LISTE_PANNEAU);
    await page3.close();
  }

  // Alix en panneau, lot 2 (plan du 18.12.2026) : « Baisse le prix… », puis « oui » ; la carte montre le nouveau prix et
  // l'ancien barré ; « Annuler » remet le prix, « Annulé » prend sa place ; la fiche du bien montre « Suivi ». À 1440×900
  // puis 390×844 ; un refus 409 (le prix changé à la main entre-temps) ; un compte hors liste n'a ni bouton ni Suivi.
  console.log("Alix en panneau : les gestes sur un bien");
  await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: ["gregory-lyonnet"] }));
  Object.assign(env, { GESTION_ALIX_CLE: gestesAlix.cle, GESTION_ALIX_COMPTES: EMAIL });
  const villa = donnees().annonces.find((a) => a.slug === BIEN_ESSAI.slug);
  Object.assign(gestesAlix, { actif: true, bien: villa.slug, montant: 0, fil: [], n: 0 });
  const prixDepart = prixAffiche(villa.prix);
  const prixDe = () => prixAffiche(donnees().annonces.find((a) => a.slug === villa.slug).prix);
  const page4 = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
  const erreurs4 = [];
  page4.on("pageerror", (e) => erreurs4.push(e.message));
  let annulations = 0, suivis = 0;
  page4.on("request", (r) => { if (/\/alix\/actions\/a[0-9a-f]{12}\/annuler$/.test(r.url())) annulations++; if (r.url().includes("/alix/actions?bien=")) suivis++; });
  const CAPT = process.env.CAPTURES;
  // La réponse attendue est déjà dans le fil après le premier tour : on attend une bulle de plus, écrite jusqu'au bout.
  const ecrire = async (texte, attendue) => {
    const compte = () => page4.evaluate((t) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].filter((b) => b.textContent.replace(/\u00a0/g, " ") === t).length, attendue);
    const avant = await compte();
    await page4.fill("#ax-champ", texte);
    await page4.keyboard.press("Enter");
    await page4.waitForFunction(([t, n]) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].filter((b) => b.textContent.replace(/\u00a0/g, " ") === t).length > n
      && !document.querySelector(".ax-fil-in[aria-busy]") && !document.querySelector(".ax-ecrit"), [attendue, avant], { timeout: 15000 });
  };
  // La dernière réponse « C'est fait. » : depuis le lot 5, la phrase d'une annulation entre au fil après elle.
  const auBout = (sel) => page4.locator(".ax-msg.alix", { has: page4.locator(".ax-bulle", { hasText: /^C'est fait\.$/ }) }).last().locator(sel);
  const lignesSuivi = () => page4.evaluate(() => [...document.querySelectorAll("#vue > .ax-suivi .ax-trace")].map((t) => ({
    t: t.querySelector(".ax-trace-t").textContent.replace(/\u00a0/g, " "), q: t.querySelector(".ax-trace-q").textContent, alix: t.querySelector(".ax-trace-alix").getAttribute("aria-label") })));
  try {
    await page4.goto(ADRESSE + "/gestion/connexion");
    await page4.fill('input[name="email"]', EMAIL);
    await page4.fill('input[name="pass"]', MDP);
    await Promise.all([page4.waitForURL(/\/gestion\/$/), page4.locator('#formulaire [type="submit"]').click()]);
    await page4.waitForFunction(() => typeof S !== "undefined" && S.pret);
    // Fermé, le bouton se lit « Alix, nouveau message » quand une ligne « À traiter » attend (lot 3 ; ici, Match).
    const etoile = page4.getByRole("button", { name: /^Alix(, nouveau message)?$/ });
    await etoile.waitFor({ timeout: 5000 });
    await etoile.click();
    await page4.locator(".ax-fil-in .ax-msg").nth(1).waitFor({ timeout: 3000 });

    await ecrire("Baisse le prix de la villa d'essai à 2 500 000", "Je passe le prix à CHF 2500000 ? Répondez oui pour confirmer.");
    cas("gestes : la demande de confirmation n'a ni carte ni « Annuler »", await page4.locator(".ax-carte, .ax-annuler").count() === 0 && prixDe() === prixDepart);
    await ecrire("oui", "C'est fait.");
    const carte = auBout(".ax-carte");
    cas("gestes : le « oui » a écrit le prix en Alix, sous le tour de la requête", prixDe() === "CHF 2’500’000"
      && /^[0-9a-f]{32}$/.test(conversationAlix.recus.at(-1)?.tour || ""));
    cas("1440×900 : la carte montre le nouveau prix et l'ancien barré", await carte.count() === 1
      && (await carte.locator(".ax-carte-t").textContent()) === villa.titre
      && (await carte.locator(".ax-carte-prix > span").textContent()) === "CHF 2’500’000" && (await carte.locator(".ax-carte-prix s").textContent()) === prixDepart
      && await carte.locator(".ax-carte-photo img").count() === 1);
    cas("1440×900 : sous le titre, la commune puis la référence ; lus « titre, commune, référence, prix »",
      JSON.stringify(await carte.locator(".ax-carte-s > span").allTextContents()) === JSON.stringify([villa.localite, villa.reference])
      && await carte.getAttribute("aria-label") === `${villa.titre}, ${villa.localite}, ${villa.reference}, CHF 2’500’000 au lieu de ${prixDepart}`);
    const annuler = auBout(".ax-annuler");
    cas("1440×900 : « Annuler » sous la réponse, nommé avec le bien", await annuler.count() === 1 && (await annuler.textContent()) === "Annuler"
      && await annuler.getAttribute("aria-label") === "Annuler, " + villa.titre);
    cas("1440×900 : la carte en bleu glace", await carte.evaluate((c) => getComputedStyle(c).backgroundColor) === "rgb(227, 239, 255)");
    if (CAPT) await page4.screenshot({ path: path.join(CAPT, "alix-prix-ordinateur.png") });

    // La carte ouvre la fiche du bien, panneau ouvert ; le Suivi y est, avec la baisse.
    await carte.click();
    await page4.waitForFunction((slug) => S.vue === "fiche" && S.bien === slug, villa.slug);
    await page4.locator("#vue > .ax-suivi .ax-trace").first().waitFor({ timeout: 5000 });
    cas("1440×900 : la carte ouvre la fiche du bien, le panneau reste ouvert", await page4.getAttribute("#ax-bouton", "aria-expanded") === "true");
    let suivi = await lignesSuivi();
    cas("1440×900 : la fiche montre « Suivi », une ligne « Prix passé de … à … », l'étoile « Par Alix », la date",
      (await page4.textContent("#vue > .ax-suivi h2")) === "Suivi" && suivi.length === 1 && suivi[0].t === `Prix passé de ${prixDepart} à CHF 2’500’000.`
      && suivi[0].alix === "Par Alix" && /^Aujourd’hui, \d\d h \d\d$/.test(suivi[0].q.replace(/\u00a0/g, " ")));
    await page4.waitForFunction(() => document.querySelector("#vue .f-prix")?.textContent === "CHF 2’500’000", null, { timeout: 5000 });
    cas("1440×900 : la fiche relit le prix écrit par Alix", true);
    cas("1440×900 : le Suivi entre les chiffres et la Présentation", await page4.evaluate(() => { const b = document.querySelector("#vue > .ax-suivi"); return (b.previousElementSibling.matches(".specs, .f-tete")) && b.nextElementSibling.matches(".f-corps"); }));

    // « Annuler » : désactivé pendant l'envoi (un seul appel au double clic), puis « Annulé », le prix remis.
    const envoi = await page4.evaluate(() => {
      const fait = () => [...document.querySelectorAll(".ax-msg.alix")].filter((m) => m.querySelector(".ax-bulle")?.textContent === "C'est fait.").at(-1);
      // Un vrai clic donne le focus au bouton ; click() seul, non.
      fait().querySelector(".ax-annuler").focus(); fait().querySelector(".ax-annuler").click(); const d = fait().querySelector(".ax-annuler"); const desactive = !!d && d.disabled; d?.click(); return desactive;
    });
    await auBout(".ax-annule").waitFor({ timeout: 5000 });
    cas("1440×900 : « Annuler » désactivé pendant l'envoi, un seul appel", envoi && annulations === 1);
    cas("1440×900 : « Annuler » remet le prix, « Annulé » s'affiche", prixDe() === prixDepart && (await auBout(".ax-annule").textContent()) === "Annulé"
      && await auBout(".ax-annuler").count() === 0 && (await auBout(".ax-carte-prix > span").textContent()) === prixDepart && await auBout(".ax-carte-prix s").count() === 0);
    cas("1440×900 : après le clic, le curseur est dans le champ", await page4.evaluate(() => document.activeElement.id === "ax-champ"));
    await page4.waitForFunction(() => document.querySelectorAll("#vue > .ax-suivi .ax-trace").length === 2, null, { timeout: 5000 });
    suivi = await lignesSuivi();
    cas("1440×900 : le Suivi de la fiche ouverte se relit : deux lignes « Prix passé de … à … »",
      suivi[0].t === `Prix passé de CHF 2’500’000 à ${prixDepart}.` && suivi[1].t === `Prix passé de ${prixDepart} à CHF 2’500’000.`);
    await page4.waitForFunction((p) => document.querySelector("#vue .f-prix")?.textContent === p, prixDepart, { timeout: 5000 });
    cas("1440×900 : la fiche relit le prix remis", true);
    const avantRendu = suivis;
    await page4.evaluate(() => rendreGarder());
    await page4.waitForTimeout(100);
    cas("1440×900 : la fiche redessinée garde le Suivi, sans le relire", await page4.locator("#vue > .ax-suivi .ax-trace").count() === 2 && suivis === avantRendu);
    if (CAPT) {
      await page4.locator("#vue > .ax-suivi").scrollIntoViewIfNeeded();
      await page4.screenshot({ path: path.join(CAPT, "alix-suivi-ordinateur.png") });
    }

    // 390×844 : l'historique rattache les gestes aux anciens messages ; une nouvelle baisse, puis Annuler.
    await page4.keyboard.press("Escape");
    await page4.setViewportSize({ width: 390, height: 844 });
    await page4.evaluate(() => A.aller("portefeuille"));
    await page4.waitForTimeout(300);
    await etoile.click();
    await page4.waitForFunction(() => document.querySelectorAll(".ax-fil-in .ax-msg").length >= 6 && !document.querySelector(".ax-fil-in[aria-busy]"), null, { timeout: 5000 });
    // La phrase de l'annulation reste seule : la carte du bien est déjà sous la réponse, juste au-dessus.
    const avecAnnule = page4.locator(".ax-msg.alix", { has: page4.locator(".ax-annule") });
    const phraseRelue = page4.locator(".ax-msg.alix", { has: page4.locator(".ax-bulle", { hasText: "est de nouveau" }) });
    cas("390×844 : l'historique rattache la carte et « Annulé » à l'ancienne réponse ; la phrase de l'annulation reste seule",
      await avecAnnule.count() === 1 && await avecAnnule.locator(".ax-carte").count() === 1 && await phraseRelue.count() === 1 && await phraseRelue.locator(".ax-carte").count() === 0
      && await page4.locator(".ax-msg.alix .ax-carte").count() === 1
      && (await avecAnnule.locator(".ax-annule").textContent()) === "Annulé" && await page4.locator(".ax-annuler").count() === 0);
    await page4.click("#ax-champ");
    await ecrire("Baisse le prix de la villa d'essai à 2 400 000", "Je passe le prix à CHF 2400000 ? Répondez oui pour confirmer.");
    await ecrire("oui", "C'est fait.");
    cas("390×844 : la carte montre le nouveau prix et l'ancien barré", (await auBout(".ax-carte-prix > span").textContent()) === "CHF 2’400’000"
      && (await auBout(".ax-carte-prix s").textContent()) === prixDepart && await page4.locator(".ax-carte-prix s").count() === 1);
    cas("390×844 : un seul « Annuler », sous la dernière réponse ; l'ancienne garde « Annulé »", await page4.locator(".ax-annuler").count() === 1
      && await auBout(".ax-annuler").count() === 1 && await page4.locator(".ax-annule").count() === 1);
    // Mesurée une fois le panneau immobile (deux images sans mouvement) ; en échec, les mesures sont écrites.
    const mesurer = () => auBout(".ax-carte").evaluate(async (c) => {
      let avant = null;
      for (let i = 0; i < 40; i++) {
        await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
        const r = c.getBoundingClientRect();
        if (avant && Math.abs(r.left - avant.left) < 0.5 && Math.abs(r.right - avant.right) < 0.5) break;
        avant = r;
      }
      const r = c.getBoundingClientRect();
      return { gauche: r.left, droite: r.right, largeur: innerWidth, defile: c.scrollWidth, visible: c.clientWidth };
    });
    const tient = (m) => m.gauche >= 16 && m.droite <= m.largeur - 16 && m.defile <= m.visible + 1;
    const mesureCarte = await mesurer();
    const carteTient = tient(mesureCarte);
    if (!carteTient) console.log("   mesures de la carte :", JSON.stringify(mesureCarte));
    cas("390×844 : la carte tient dans le panneau", carteTient);
    // Une autre police (la CI n'a pas celles du Mac) : tout le panneau en chasse fixe, le champ en grand, ce qui élargit
    // sa taille propre (20 caractères). Rien ne doit élargir le panneau au-delà de l'écran.
    await page4.addStyleTag({ content: ".ax-panneau,.ax-panneau *{font-family:monospace!important}.ax-champ{font-size:40px!important}" });
    const mesurePolice = await mesurer();
    await page4.evaluate(() => document.head.lastElementChild.remove());
    const policeTient = tient(mesurePolice);
    if (!policeTient) console.log("   mesures de la carte, autre police :", JSON.stringify(mesurePolice));
    cas("390×844 : avec une police plus large, la carte tient toujours dans le panneau", policeTient);
    if (CAPT) await page4.screenshot({ path: path.join(CAPT, "alix-prix-telephone.png") });
    await auBout(".ax-annuler").click();
    await auBout(".ax-annule").waitFor({ timeout: 5000 });
    cas("390×844 : « Annuler » remet le prix, « Annulé » s'affiche", prixDe() === prixDepart && await page4.locator(".ax-annule").count() === 2
      && (await auBout(".ax-carte-prix > span").textContent()) === prixDepart && await page4.locator(".ax-carte-prix s").count() === 0);
    await auBout(".ax-carte").click();
    await page4.waitForFunction((slug) => S.vue === "fiche" && S.bien === slug, villa.slug);
    await page4.waitForFunction(() => document.querySelectorAll("#vue > .ax-suivi .ax-trace").length === 4, null, { timeout: 5000 });
    await page4.waitForTimeout(450);
    suivi = await lignesSuivi();
    cas("390×844 : la carte rabat le panneau et ouvre la fiche, qui montre « Suivi » et ses lignes « Prix passé de … à … »",
      await page4.getAttribute("#ax-bouton", "aria-expanded") === "false" && suivi.every((l) => /^Prix passé de .+ à .+\.$/.test(l.t))
      && suivi[0].t === `Prix passé de CHF 2’400’000 à ${prixDepart}.` && suivi[1].t === `Prix passé de ${prixDepart} à CHF 2’400’000.`);
    cas("390×844 : le Suivi tient dans la largeur", await page4.evaluate(() => { const b = document.querySelector("#vue > .ax-suivi"); return b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= innerWidth; }));
    if (CAPT) {
      await page4.locator("#vue > .ax-suivi").scrollIntoViewIfNeeded();
      await page4.screenshot({ path: path.join(CAPT, "alix-suivi-telephone.png") });
    }

    // 409 : le prix changé à la main entre-temps ; le refus prend la place d'« Annuler ».
    await page4.setViewportSize({ width: 1440, height: 900 });
    await etoile.click();
    await page4.waitForFunction(() => !document.querySelector(".ax-fil-in[aria-busy]") && document.querySelectorAll(".ax-msg.alix .ax-carte").length >= 2, null, { timeout: 5000 });
    await ecrire("Baisse le prix de la villa d'essai à 2 300 000", "Je passe le prix à CHF 2300000 ? Répondez oui pour confirmer.");
    await ecrire("oui", "C'est fait.");
    const main = await page4.evaluate(async (slug) => { await API.donnees(); return (await API.enregistrer(slug, { prix: { montant: 2200000, devise: "CHF" } })) && true; }, villa.slug);
    // Pendant le refus, ce que le fil (zone vivante) reçoit d'éléments nouveaux, et ce que la zone d'annonce dit.
    await page4.evaluate(() => {
      const ajouts = window.__axAjouts = { elements: 0, annonces: [] };
      new MutationObserver((l) => { for (const r of l) for (const n of r.addedNodes) if (n.nodeType === 1) ajouts.elements += 1 + n.querySelectorAll("*").length; })
        .observe(document.querySelector(".ax-fil-in"), { childList: true, subtree: true });
      const zone = document.querySelector('.ax-cache[role="status"]');
      new MutationObserver(() => { if (zone.textContent) ajouts.annonces.push(zone.textContent); }).observe(zone, { childList: true, characterData: true, subtree: true });
    });
    await auBout(".ax-annuler").click();
    await auBout(".ax-annule").waitFor({ timeout: 5000 });
    cas("409 : le prix changé à la main, le refus s'affiche à la place d'« Annuler »", main && prixDe() === "CHF 2’200’000"
      && (await auBout(".ax-annule").textContent()) === "Le prix a changé depuis. Rien n'est annulé." && await page4.locator(".ax-annuler").count() === 0);
    const prixRelu = await page4.waitForFunction(() => [...document.querySelectorAll(".ax-msg.alix")].filter((m) => m.querySelector(".ax-bulle")?.textContent === "C'est fait.").at(-1)?.querySelector(".ax-carte-prix > span")?.textContent === "CHF 2’200’000", null, { timeout: 5000 }).then(() => true, () => false);
    cas("409 : la carte relit le bien : le prix courant, sans ancien barré", prixRelu && (await auBout(".ax-carte-prix > span").textContent()) === "CHF 2’200’000"
      && await page4.locator(".ax-carte-prix s").count() === 0
      && await page4.evaluate(() => [...document.querySelectorAll(".ax-carte-prix > span")].every((s) => s.textContent === "CHF 2’200’000")));
    await page4.waitForTimeout(400);
    const ajouts = await page4.evaluate(() => window.__axAjouts);
    // Plafond : le refus (un élément) et, sur chaque carte du bien, son prix réécrit (un élément) ; rien d'autre. Une
    // carte réécrite en entier en ajoute une dizaine, et serait relue par le lecteur d'écran.
    const cartesDuBien = await page4.locator(`.ax-carte[data-ax-bien="${villa.slug}"]`).count();
    cas("409 : le fil ne reçoit que le refus et les prix changés ; le refus n'est dit qu'une fois", ajouts.elements <= 1 + cartesDuBien
      && JSON.stringify(ajouts.annonces) === JSON.stringify(["Le prix a changé depuis. Rien n'est annulé."])
      && await page4.locator('.ax-fil-in .ax-cartes-m[aria-live="off"]').count() === cartesDuBien && await page4.locator('.ax-fil-in .ax-gestes[aria-live="off"]').count() === cartesDuBien
      || (console.log("   ajouts :", JSON.stringify(ajouts), "cartes :", cartesDuBien), false));
    // Greg change le prix à la main dans la fiche : les cartes suivent.
    await page4.evaluate(async (slug) => { await API.donnees(); const r = await API.enregistrer(slug, { prix: { montant: 2100000, devise: "CHF" } }); remplacerBien(r.annonce); rendreGarder(); }, villa.slug);
    cas("à la main dans la gestion : les cartes montrent le prix courant", await page4.waitForFunction(() => [...document.querySelectorAll(".ax-carte-prix > span")].every((s) => s.textContent === "CHF 2’100’000"), null, { timeout: 3000 }).then(() => true, () => false));
    cas("gestes : sans erreur dans la console", !erreurs4.length || (console.log(erreurs4.join("\n")), false));

    // Un compte hors liste : ni bouton, ni Suivi sur la fiche du même bien.
    await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: [] }));
    await page4.reload();
    await page4.waitForFunction(() => typeof S !== "undefined" && S.pret);
    const suivisAvant = suivis;
    await page4.evaluate((slug) => A.ouvrir(slug), villa.slug);
    await page4.waitForTimeout(800);
    cas("hors liste : la fiche du bien n'a pas de « Suivi », et il n'y a pas de bouton Alix", await page4.evaluate(() => S.vue === "fiche")
      && await page4.locator("#vue .ax-suivi").count() === 0 && await page4.locator("#ax-bouton").count() === 0 && suivis === suivisAvant
      && !(await page4.textContent("#vue")).includes("Suivi"));
  } finally {
    R2.objets.delete(LISTE_PANNEAU);
    gestesAlix.actif = false;
    delete env.GESTION_ALIX_CLE;
    delete env.GESTION_ALIX_COMPTES;
    await page4.close();
  }

  // Alix en panneau, lot 3 (plan du 18.12.2026, tâches 4 et 5) : « À traiter » au-dessus du fil, les cinq boucles, à
  // 1440×900 puis 390×844. D'abord une relance due et une fiche en brouillon : le bandeau en montre 2 ; « Relancé ? »
  // « Oui » ; la ligne part, la fiche du client porte la date du jour, la phrase d'Alix arrive dans le fil ; panneau
  // fermé, une ligne déjà vue n'allume plus le bouton (Julien, 23.12.2026). Puis deux demandes du site (« Visite fixée ? » Oui, et Plus
  // tard : rappel demain à 9 h), un visiteur du journal sans nom (« Nom manquant », puis « Enregistrer »), un rappel
  // (« Fait », rien dans le fil), « Terminée » sur la fiche, et Match. Un compte hors liste n'a ni bandeau ni bouton.
  // Données d'essai seulement : noms « … Essai », numéros +41 79 000 00 xx.
  console.log("Alix en panneau : À traiter");
  await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: ["gregory-lyonnet"] }));
  Object.assign(traceAlix, { actif: true, fil: [], n: 0, journal: [], rappels: [] });
  const jourGeneve = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date());
  const donneesAvant = gh.fichiers?.[CHEMIN_DONNEES] ?? JSON.stringify(donnees(), null, 2) + "\n";
  const demandesPosees = [];
  const page5 = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
  const erreurs5 = [];
  page5.on("pageerror", (e) => erreurs5.push(e.message));
  // « Appeler » est un lien tel:, « WhatsApp » un lien wa.me : ici, ils ne quittent pas la page.
  await page5.addInitScript(() => document.addEventListener("click", (e) => { const a = e.target.closest && e.target.closest('a[href^="tel:"], a[href^="https://wa.me/"]'); if (a) e.preventDefault(); }, true));
  const CAPT5 = process.env.CAPTURES;
  const lignesBandeau = () => page5.evaluate(() => [...document.querySelectorAll(".ax-taches .ax-tache")].map((t) => ({
    id: t.dataset.axTache, nom: t.querySelector(".ax-tache-nom").textContent, quoi: t.querySelector(".ax-tache-quoi").textContent })));
  const nombre = () => page5.evaluate(() => document.querySelector(".ax-taches .ax-num-plus")?.textContent ?? "");
  const allume = () => page5.evaluate(() => { const b = document.getElementById("ax-bouton"); return b.classList.contains("ax-nonlu") && b.getAttribute("aria-label") === "Alix, nouveau message" && !/\d/.test(b.textContent); });
  const bouton = page5.locator("#ax-bouton");
  const tache = (quoi) => page5.locator(".ax-taches .ax-tache", { has: page5.locator(".ax-tache-quoi", { hasText: quoi }) });
  const dansLeFil = (t) => page5.waitForFunction((x) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].some((b) => b.textContent.replace(/\u00a0/g, " ") === x), t, { timeout: 5000 }).then(() => true, () => false);
  const bullesAlix = () => page5.evaluate(() => document.querySelectorAll(".ax-msg.alix").length);
  const sansLigne = (id) => page5.waitForFunction((x) => !document.querySelector(`.ax-taches [data-ax-tache="${x}"]`), id, { timeout: 8000 }).then(() => true, () => false);
  // Le panneau rouvert relit le bandeau ; on attend qu'il montre `n` lignes.
  const rouvrir = async (n) => {
    if (await bouton.getAttribute("aria-expanded") === "true") await bouton.click();
    await bouton.click();
    return page5.waitForFunction((x) => (document.querySelector(".ax-taches .ax-num-plus")?.textContent || "0") === String(x), n, { timeout: 8000 }).then(() => true, () => false);
  };
  // Les contacts actifs donnent des biens à rapprocher dans Match : suspendus, ils n'en donnent plus.
  const suspendreContacts = () => page5.evaluate(async () => {
    const c = await API.clients();
    for (const r of c.recherches || []) if (r.suivi?.statut !== "suspendue") await API.enregistrerRecherche(r.id, { suivi: { ...(r.suivi || {}), statut: "suspendue" } });
  });
  // Une demande du site, rangée dans R2 comme gestion/demandes.mjs la range.
  const demande = async (nom, telephone, slug) => {
    const recue = new Date().toISOString();
    const cle = `demandes/${recue.slice(0, 10)}/${recue.replace(/[:.]/g, "-")}-${Math.random().toString(16).slice(2, 10)}.json`;
    await R2.put(cle, JSON.stringify({ nom, email: "visiteur@essai.test", telephone, chemin: `/property/${slug}`, langue: "fr", recue }));
    demandesPosees.push(cle);
  };
  try {
    const d0 = donnees();
    const fiches = d0.annonces.filter((a) => !a.archivee && !a.fiche).slice(0, 1);
    const brouillons = [d0.annonces.find((a) => a.slug === BIEN_ESSAI.slug), ...fiches];
    if (brouillons.length < 2 || brouillons.some((b) => !b)) throw new Error("pas assez de biens pour deux fiches en brouillon");

    await page5.goto(ADRESSE + "/gestion/connexion");
    await page5.fill('input[name="email"]', EMAIL);
    await page5.fill('input[name="pass"]', MDP);
    await Promise.all([page5.waitForURL(/\/gestion\/$/), page5.locator('#formulaire [type="submit"]').click()]);
    await page5.waitForFunction(() => typeof S !== "undefined" && S.pret);
    await bouton.waitFor({ timeout: 5000 });
    await suspendreContacts();

    const TAILLES = [["1440×900", 1440, 900, "Claire", "41", "51"], ["390×844", 390, 844, "Paul", "42", "52"]];
    for (const [taille, largeur, hauteur, prenom, n1, n2] of TAILLES) {
      const client = `${prenom} Relance Essai`, numero = `+41 79 000 00 ${n1}`;
      await page5.setViewportSize({ width: largeur, height: hauteur });
      // La fiche en brouillon de cette taille : née de « Nouvelle fiche », jamais enregistrée (ficheBrouillon).
      const d = donnees(), brouillon = d.annonces.find((a) => a.slug === brouillons[largeur === 1440 ? 0 : 1].slug);
      brouillon.fiche = { langueTexte: "fr" };
      gh.poser(CHEMIN_DONNEES, JSON.stringify(d, null, 2) + "\n");
      // Une relance due hier, sur un contact actif.
      const hier = new Date(Date.parse(jourGeneve + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);
      const rech = await page5.evaluate(([nom, telephone, relance]) => API.enregistrerRecherche(null, { client: { nom, telephone }, criteres: { communes: ["Nulle-Part-Essai"] }, suivi: { statut: "active", relance } }), [client, numero, hier]);
      // Le bouton se lit au chargement : la page relue, il passe en bleu, sans nombre.
      await page5.reload();
      await page5.waitForFunction(() => typeof S !== "undefined" && S.pret);
      await bouton.waitFor({ timeout: 5000 });
      await page5.waitForFunction(() => document.getElementById("ax-bouton")?.classList.contains("ax-nonlu"), null, { timeout: 5000 }).catch(() => {});
      cas(`${taille} : panneau fermé, le bouton en bleu, lu « Alix, nouveau message », sans nombre`, await allume());
      await bouton.click();
      await page5.waitForFunction(() => document.querySelectorAll(".ax-taches .ax-tache").length > 0, null, { timeout: 5000 });
      let lignes = await lignesBandeau();
      cas(`${taille} : « À traiter » montre 2 : la relance, puis la fiche en brouillon`, await nombre() === "2" && lignes.length === 2
        && lignes[0].nom === client && lignes[0].quoi === "À relancer aujourd’hui" && lignes[1].nom === (brouillon.fiche?.titre || brouillon.titre) && lignes[1].quoi === "Fiche PDF en brouillon"
        || (console.log("   lignes :", JSON.stringify(lignes), await nombre()), false));
      cas(`${taille} : le titre « À traiter » au-dessus du fil, dans l'en-tête, à gauche du bouton`, await page5.waitForFunction(() => {
        const t = document.querySelector(".ax-taches-t").getBoundingClientRect(), b = document.getElementById("ax-bouton").getBoundingClientRect(), f = document.querySelector(".ax-fil").getBoundingClientRect(), l = document.querySelector(".ax-taches-l").getBoundingClientRect();
        return t.right < b.left && Math.abs((t.top + t.bottom) / 2 - (b.top + b.bottom) / 2) <= 2 && l.bottom - parseFloat(getComputedStyle(document.querySelector(".ax-taches-l")).paddingBottom) + 12 <= f.top + 1 && document.querySelector(".ax-taches-t").textContent.trim().startsWith("À traiter");
      }, null, { timeout: 5000 }).then(() => true, () => false));
      if (CAPT5) await page5.screenshot({ path: path.join(CAPT5, `alix-a-traiter-ouvert-${largeur}.png`) });

      // Le titre replie le bandeau : « › À traiter 2 » seul ; replié, il le reste à la lecture suivante.
      await page5.click(".ax-taches-t");
      cas(`${taille} : le titre replie le bandeau, « À traiter 2 » reste dans l'en-tête`, await page5.locator(".ax-taches .ax-tache").count() === 0
        && await page5.getAttribute(".ax-taches-t", "aria-expanded") === "false" && await nombre() === "2");
      if (CAPT5) await page5.screenshot({ path: path.join(CAPT5, `alix-a-traiter-replie-${largeur}.png`) });
      await bouton.click(); await bouton.click();
      await page5.waitForTimeout(500);
      cas(`${taille} : replié, il le reste après une nouvelle lecture`, await page5.locator(".ax-taches .ax-tache").count() === 0 && await nombre() === "2");
      await page5.click(".ax-taches-t");

      // La relance : la ligne s'ouvre sur place (Appeler, WhatsApp, Contact) ; Échap la ferme sans fermer le panneau.
      const ligne = page5.locator(".ax-taches .ax-tache-l").first();
      await ligne.click();
      const chiffres = numero.replace(/\D/g, "");
      cas(`${taille} : la ligne ouverte montre Appeler, WhatsApp, Contact`, JSON.stringify(await page5.locator(".ax-tache-gestes > *").allTextContents()) === JSON.stringify(["Appeler", "WhatsApp", "Contact"])
        && await page5.getAttribute('.ax-tache-gestes a:has-text("Appeler")', "href") === "tel:+" + chiffres
        && await page5.getAttribute('.ax-tache-gestes a:has-text("WhatsApp")', "href") === "https://wa.me/" + chiffres
        && await ligne.getAttribute("aria-expanded") === "true");
      if (CAPT5) await page5.screenshot({ path: path.join(CAPT5, `alix-a-traiter-ligne-${largeur}.png`) });
      await ligne.focus();
      await page5.keyboard.press("Escape");
      cas(`${taille} : Échap ferme la ligne, le panneau reste ouvert`, await page5.locator(".ax-tache-zone").count() === 0
        && await bouton.getAttribute("aria-expanded") === "true" && await page5.evaluate(() => document.activeElement?.classList.contains("ax-tache-l")));
      await page5.keyboard.press("Enter");
      cas(`${taille} : Entrée rouvre la ligne`, await page5.locator(".ax-tache-zone").count() === 1);
      await page5.click('.ax-tache-gestes a:has-text("Appeler")');
      await page5.locator(".ax-tache-q").waitFor({ timeout: 3000 });
      cas(`${taille} : après « Appeler », « Relancé ? » avec « Oui » et « Plus tard »`, (await page5.textContent(".ax-tache-qt")).replace(/\u00a0/g, " ") === "Relancé ?"
        && JSON.stringify(await page5.locator(".ax-tache-q .ax-oui-non button").allTextContents()) === JSON.stringify(["Oui", "Plus tard"]));
      await page5.click('.ax-tache-q button:has-text("Oui")');
      await page5.waitForFunction(() => document.querySelectorAll(".ax-taches .ax-tache").length === 1, null, { timeout: 8000 });
      lignes = await lignesBandeau();
      cas(`${taille} : « Oui » : la ligne part, il en reste 1, le focus passe à la suivante`, await nombre() === "1" && lignes[0].quoi === "Fiche PDF en brouillon"
        && await page5.evaluate(() => document.activeElement?.dataset.axLigne?.startsWith("f-")));
      cas(`${taille} : la phrase « J’ai noté la relance de ${client}. » arrive dans le fil`, await dansLeFil(`J’ai noté la relance de ${client}.`));
      await page5.keyboard.press("Escape");
      cas(`${taille} : panneau fermé, la ligne qui reste a déjà été vue : le bouton est éteint`, await bouton.getAttribute("aria-expanded") === "false"
        && await bouton.getAttribute("aria-label") === "Alix" && !(await allume()));
      // Le client dans Contacts : le dernier contact noté au jour, gardé sans être affiché (maquette, Julien, 19.12.2026).
      await page5.evaluate((id) => A["voir-recherche"](id), rech.id);
      const fiche = await page5.waitForFunction((x) => RECHERCHES.find((r) => r.id === x.id)?.brut?.suivi?.dernierContact === x.j, { id: rech.id, j: jourGeneve }, { timeout: 5000 }).then(() => true, () => false);
      await page5.locator("#vue .cp-tete").waitFor();
      cas(`${taille} : le dernier contact du client est noté au jour, la page client ne l'affiche pas`, fiche && !(await page5.textContent("#vue")).includes("Dernier contact"));
      await page5.evaluate(() => A.aller("portefeuille"));

      // Les autres boucles : deux demandes du site, un visiteur sans nom, Match, la fiche en brouillon, un rappel.
      const appelOui = `Léa${prenom} Appel Essai`, appelTard = `Marc${prenom} Appel Essai`, visiteur = `+4179000${n2}00`;
      await demande(appelOui, `+41 79 000 01 ${n1}`, BIEN_ESSAI.slug);
      await demande(appelTard, `+41 79 000 02 ${n1}`, BIEN_ESSAI.slug);
      traceAlix.journal = [{ personne: visiteur, nom: "", role: "visiteur", dernier: Math.floor(Date.now() / 1000) - 600, messages: 2, extraits: [] }];
      traceAlix.rappels = [{ id: `essai-${n1}`, texte: "rappeler le notaire essai", quand: Math.floor(Date.now() / 1000) - 300, etat: "envoye" }];
      const rechMatch = await page5.evaluate(() => API.enregistrerRecherche(null, { client: { nom: "Match Essai", telephone: "+41 79 000 03 00" }, criteres: { communes: ["Cologny"] }, suivi: { statut: "active" } }));
      cas(`${taille} : six lignes : deux appels, le visiteur, Match, la fiche, le rappel`, await rouvrir(6) || (console.log("   lignes :", JSON.stringify(await lignesBandeau())), false));
      cas(`${taille} : trois lignes visibles, puis « Voir les 6 »`, await page5.locator(".ax-taches .ax-tache").count() === 3 && (await page5.textContent(".ax-taches-plus")) === "Voir les 6");
      await page5.click(".ax-taches-plus");
      lignes = await lignesBandeau();
      const ordre = lignes.map((l) => l.quoi).join(" | "), duBien = brouillons[0].titre;
      cas(`${taille} : « Voir les 6 » : du plus urgent au moins urgent, puis « Voir moins »`, lignes.length === 6 && (await page5.textContent(".ax-taches-plus")) === "Voir moins"
        && ordre === `Attend un appel, aujourd’hui, ${duBien} | Attend un appel, aujourd’hui, ${duBien} | Visiteur sans nom, 2 messages | Match | Fiche PDF en brouillon | Rappel`
        && lignes[2].nom === visiteur.replace(/^\+41(\d\d)(\d{3})(\d\d)(\d\d)$/, "+41 $1 $2 $3 $4") && /^\d+ biens? à rapprocher$/.test(lignes[3].nom) && lignes[5].nom === "Rappeler le notaire essai"
        || (console.log("   ordre :", ordre, JSON.stringify(lignes)), false));
      if (CAPT5) await page5.screenshot({ path: path.join(CAPT5, `alix-a-traiter-six-${largeur}.png`) });

      // Une demande du site : « Appeler », « Visite fixée ? » Oui ; la ligne part, Alix demande le jour et l'heure.
      const appel1 = tache(/^Attend un appel/).filter({ hasText: appelOui });
      await appel1.locator(".ax-tache-l").click();
      cas(`${taille} : « Attend un appel » ouverte : « Appeler » seul, un lien tel:`, JSON.stringify(await appel1.locator(".ax-tache-gestes > *").allTextContents()) === JSON.stringify(["Appeler"])
        && await appel1.locator('a:has-text("Appeler")').getAttribute("href") === `tel:+417900001${n1}`);
      if (CAPT5) await page5.screenshot({ path: path.join(CAPT5, `alix-a-traiter-appel-${largeur}.png`) });
      await appel1.locator('a:has-text("Appeler")').click();
      await appel1.locator(".ax-tache-q").waitFor({ timeout: 3000 });
      cas(`${taille} : après « Appeler », « Visite fixée ? » avec « Oui » et « Plus tard »`, (await appel1.locator(".ax-tache-qt").textContent()).replace(/\u00a0/g, " ") === "Visite fixée ?"
        && JSON.stringify(await appel1.locator(".ax-oui-non button").allTextContents()) === JSON.stringify(["Oui", "Plus tard"]));
      if (CAPT5) await page5.screenshot({ path: path.join(CAPT5, `alix-a-traiter-visite-${largeur}.png`) });
      const idAppel1 = await appel1.getAttribute("data-ax-tache");
      await appel1.locator('.ax-oui-non button:has-text("Oui")').click();
      cas(`${taille} : « Visite fixée ? » Oui : la ligne part, il en reste 5`, await sansLigne(idAppel1) && await nombre() === "5");
      cas(`${taille} : « Quel jour et à quelle heure, la visite de ${appelOui} ? » arrive dans le fil`, await dansLeFil(`Quel jour et à quelle heure, la visite de ${appelOui} ?`));
      // La seconde : « Plus tard » ; la ligne reste, « rappel demain à 9 h » (l'heure des rappels du client).
      const appel2 = tache(/^Attend un appel/).filter({ hasText: appelTard });
      await appel2.locator(".ax-tache-l").click();
      await appel2.locator('a:has-text("Appeler")').click();
      await appel2.locator(".ax-tache-q").waitFor({ timeout: 3000 });
      const avantTard = await bullesAlix();
      await appel2.locator('.ax-oui-non button:has-text("Plus tard")').click();
      const reportee = await page5.waitForFunction(([n, b]) => [...document.querySelectorAll(".ax-taches .ax-tache")].some((t) => t.textContent.includes(n) && t.querySelector(".ax-tache-quoi").textContent === "Attend un appel, rappel demain à 9 h, " + b), [appelTard, duBien], { timeout: 8000 }).then(() => true, () => false);
      await page5.waitForTimeout(500);
      cas(`${taille} : « Plus tard » : la ligne reste, « Attend un appel, rappel demain à 9 h » et le bien, rien dans le fil`, reportee && await nombre() === "5"
        && await appel2.locator(".ax-tache-zone").count() === 0 && await bullesAlix() === avantTard);
      // Minuit passé, le rappel tombe le jour même : « rappel aujourd’hui à … ». Puis l'heure d'origine revient.
      const report = D1.sqlite.prepare("SELECT ligne, jusqua FROM alix_traites WHERE geste = 'plus-tard' AND jusqua > ?").all(Date.now());
      const bientot = Date.now() + 120_000;
      D1.sqlite.prepare("UPDATE alix_traites SET jusqua = ? WHERE geste = 'plus-tard' AND jusqua > ?").run(bientot, Date.now());
      await rouvrir(5);
      const aujourdhui = await page5.waitForFunction(([n, b]) => [...document.querySelectorAll(".ax-taches .ax-tache")].some((t) => t.textContent.includes(n)
        && t.querySelector(".ax-tache-quoi").textContent.endsWith(", " + b) && /^Attend un appel, rappel aujourd’hui à \d{1,2} h( \d{2})?$/.test(t.querySelector(".ax-tache-quoi").textContent.slice(0, -b.length - 2))), [appelTard, duBien], { timeout: 8000 }).then(() => true, () => false);
      cas(`${taille} : minuit passé, « Attend un appel, rappel aujourd’hui à … »`, aujourdhui);
      for (const r of report) D1.sqlite.prepare("UPDATE alix_traites SET jusqua = ? WHERE ligne = ?").run(r.jusqua, r.ligne);
      await rouvrir(5);

      // Le visiteur sans nom : « Ajouter aux contacts », « Nom manquant » sur un nom vide, puis le nom.
      const vis = tache(/^Visiteur sans nom/);
      await vis.locator(".ax-tache-l").click();
      cas(`${taille} : le visiteur ouvert : « Conversation », « Ajouter aux contacts »`, JSON.stringify(await vis.locator(".ax-tache-gestes > *").allTextContents()) === JSON.stringify(["Conversation", "Ajouter aux contacts"]));
      await vis.locator('button:has-text("Ajouter aux contacts")').click();
      await vis.locator(".ax-tache-input").waitFor({ timeout: 3000 });
      cas(`${taille} : « Ajouter aux contacts » : le champ « Nom » a le curseur`, await page5.evaluate(() => document.activeElement?.classList.contains("ax-tache-input") && document.activeElement.placeholder === "Nom"));
      await vis.locator('button:has-text("Enregistrer")').click();
      cas(`${taille} : un nom vide : « Nom manquant » sous le champ`, (await vis.locator(".ax-tache-err").textContent()) === "Nom manquant"
        && await vis.locator(".ax-tache-input").getAttribute("aria-invalid") === "true");
      if (CAPT5) await page5.screenshot({ path: path.join(CAPT5, `alix-a-traiter-visiteur-${largeur}.png`) });
      const nomVisiteur = `Sophie${prenom} Visiteur Essai`;
      await vis.locator(".ax-tache-input").fill(nomVisiteur);
      cas(`${taille} : « Nom manquant » part dès la frappe`, await vis.locator(".ax-tache-err").count() === 0);
      const idVis = await vis.getAttribute("data-ax-tache");
      await vis.locator('button:has-text("Enregistrer")').click();
      cas(`${taille} : « Enregistrer » : la ligne du visiteur part`, await sansLigne(idVis));
      cas(`${taille} : « J’ai ajouté ${nomVisiteur} aux contacts. » arrive dans le fil`, await dansLeFil(`J’ai ajouté ${nomVisiteur} aux contacts.`));
      const ajoute = await page5.waitForFunction((n) => RECHERCHES.some((r) => r.nom === n), nomVisiteur, { timeout: 5000 }).then(() => true, () => false);
      cas(`${taille} : le contact est dans Contacts, avec le numéro du visiteur`, ajoute && await page5.evaluate(([n, t]) => RECHERCHES.find((r) => r.nom === n)?.brut?.client?.telephone?.replace(/\D/g, "") === t.replace(/\D/g, ""), [nomVisiteur, visiteur]));

      // Le rappel : la coche « Fait » ; la ligne part, rien dans le fil.
      const rap = tache(/^Rappel$/);
      cas(`${taille} : le rappel : la coche lue « Fait : Rappeler le notaire essai »`, (await rap.locator(".ax-tache-ok").getAttribute("aria-label")).replace(/\u00a0/g, " ") === "Fait : Rappeler le notaire essai");
      if (CAPT5) { await rap.scrollIntoViewIfNeeded(); await page5.screenshot({ path: path.join(CAPT5, `alix-a-traiter-rappel-${largeur}.png`) }); }
      const idRap = await rap.getAttribute("data-ax-tache"), avantRap = await bullesAlix();
      await rap.locator(".ax-tache-ok").click();
      const rapParti = await sansLigne(idRap);
      await page5.waitForTimeout(500);
      cas(`${taille} : « Fait » : la ligne du rappel part, rien dans le fil`, rapParti && await bullesAlix() === avantRap);

      // La fiche en brouillon : « Fiche PDF », « Terminée » ; la ligne part, Alix le note.
      const fp = tache(/^Fiche PDF en brouillon$/);
      await fp.locator(".ax-tache-l").click();
      cas(`${taille} : la fiche ouverte : « Fiche PDF », « Terminée »`, JSON.stringify(await fp.locator(".ax-tache-gestes > *").allTextContents()) === JSON.stringify(["Fiche PDF", "Terminée"]));
      if (CAPT5) await page5.screenshot({ path: path.join(CAPT5, `alix-a-traiter-fiche-${largeur}.png`) });
      const idFp = await fp.getAttribute("data-ax-tache");
      await fp.locator('button:has-text("Terminée")').click();
      cas(`${taille} : « Terminée » : la ligne part`, await sansLigne(idFp));
      cas(`${taille} : « J’ai noté la fiche … comme terminée. » arrive dans le fil`, await dansLeFil(`J’ai noté la fiche « ${brouillon.fiche?.titre || brouillon.titre} » comme terminée.`));

      // Match : la ligne ouvre Match (à côté du panneau ; sur iPhone, le panneau se rabat).
      lignes = await lignesBandeau();
      cas(`${taille} : restent l'appel reporté et Match`, JSON.stringify(lignes.map((l) => l.quoi.replace(/, rappel demain.*$/, ""))) === JSON.stringify(["Attend un appel", "Match"]) && await nombre() === "2");
      await tache(/^Match$/).locator(".ax-tache-l").click();
      await page5.waitForFunction(() => S.vue === "match", null, { timeout: 5000 }).catch(() => {});
      await page5.waitForTimeout(450);
      cas(`${taille} : la ligne Match ouvre Match, ${largeur === 1440 ? "panneau ouvert" : "panneau rabattu"}`, await page5.evaluate(() => S.vue === "match")
        && await bouton.getAttribute("aria-expanded") === (largeur === 1440 ? "true" : "false"));
      if (CAPT5) await page5.screenshot({ path: path.join(CAPT5, `alix-a-traiter-match-${largeur}.png`) });

      // Ce qui reste (l'appel reporté, Match) part pour la taille suivante. Match seul reste dans la liste, bouton éteint.
      for (const cle of demandesPosees.splice(0)) R2.objets.delete(cle);
      const matchSeul = await rouvrir(1);
      if (await bouton.getAttribute("aria-expanded") === "true") await bouton.click();
      await page5.waitForTimeout(300);
      cas(`${taille} : Match seul : « À traiter 1 », panneau fermé, le bouton reste « Alix », éteint`, matchSeul
        && await page5.evaluate(() => { const b = document.getElementById("ax-bouton"); return !b.classList.contains("ax-nonlu") && b.getAttribute("aria-label") === "Alix"; }));
      traceAlix.journal = []; traceAlix.rappels = [];
      await suspendreContacts();
      void rechMatch;
      await page5.evaluate(() => A.aller("portefeuille"));
    }

    // Plus rien à traiter : le bandeau part, le bouton est éteint.
    const vide = await rouvrir(0).then(() => page5.waitForFunction(() => document.querySelector(".ax-taches").hidden, null, { timeout: 8000 }).then(() => true, () => false));
    cas("plus de ligne : le bandeau part", vide);
    await page5.keyboard.press("Escape");
    if (await bouton.getAttribute("aria-expanded") === "true") await bouton.click();
    cas("…panneau fermé, le bouton est éteint", await page5.evaluate(() => { const b = document.getElementById("ax-bouton"); return !b.classList.contains("ax-nonlu") && b.getAttribute("aria-label") === "Alix"; }));
    cas("à traiter : sans erreur dans la console", !erreurs5.length || (console.log(erreurs5.join("\n")), false));

    // Un compte hors liste : ni bandeau ni bouton, aucun appel à « À traiter ».
    await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: [] }));
    let appelsTraiter = 0;
    page5.on("request", (r) => { if (r.url().includes("/alix/a-traiter")) appelsTraiter++; });
    await page5.reload();
    await page5.waitForFunction(() => typeof S !== "undefined" && S.pret);
    await page5.waitForTimeout(800);
    cas("hors liste : ni bandeau « À traiter » ni bouton Alix", await page5.locator("#ax-bouton, .ax-taches").count() === 0 && appelsTraiter === 0);
  } finally {
    R2.objets.delete(LISTE_PANNEAU);
    for (const cle of demandesPosees) R2.objets.delete(cle);
    Object.assign(traceAlix, { actif: false, journal: [], rappels: [] });
    gh.poser(CHEMIN_DONNEES, donneesAvant);
    await page5.setViewportSize({ width: 1440, height: 900 });
    await page5.close();
  }

  // Alix en panneau, lot 4 (plan du 18.12.2026, tâche 5) : les pièces et la fiche, à 1440×900 puis 390×844. Le plus et
  // son menu ; un PDF joint part tout de suite, sa puce au-dessus du champ ; un type refusé s'écrit au-dessus du champ ; le
  // message part avec la pièce et la réponse dit son contenu ; la pièce reste sous la bulle de Greg. « Fais une fiche
  // anonyme… » avec une photo : 202, la carte entre dans le fil et ses trois étapes passent dans l'ordre, puis « La
  // voici. » et la carte finie ; l'aperçu s'ouvre au clic, Échap le ferme et rend le focus. « Arrêter » retire la carte
  // d'un tour en cours. La ligne « Envoyer à … ? » : « Envoyer », la phrase arrive dans le fil. Un compte hors liste n'a
  // ni plus ni aperçu. Données d'essai seulement.
  console.log("Alix en panneau : les documents");
  await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: ["gregory-lyonnet"] }));
  Object.assign(piecesAlix, { actif: true, fil: [], n: 0, recus: [], arretes: [], sansFin: false, envoi: null, gestesEnvoi: [], corpsEnvoi: [],
    etatEnvoi: null, pannesTour: 0, attentePost: 0, dejaFini: false });
  piecesAlix.tours.clear();
  const page6 = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
  const erreurs6 = [];
  page6.on("pageerror", (e) => erreurs6.push(e.message));
  // Les dépôts : leur adresse, leur en-tête X-Nom-Fichier, combien partent en même temps.
  const depots6 = { liste: [], enVol: 0, max: 0 };
  const estDepot = (r) => r.method() === "POST" && /\/api\/gestion\/alix\/pieces(\?|$)/.test(r.url());
  page6.on("request", (r) => { if (!estDepot(r)) return; depots6.liste.push({ url: r.url(), nom: r.headers()["x-nom-fichier"] }); depots6.max = Math.max(depots6.max, ++depots6.enVol); });
  for (const ev of ["requestfinished", "requestfailed"]) page6.on(ev, (r) => { if (estDepot(r)) depots6.enVol--; });
  // Les adresses blob: créées et rendues par le panneau.
  await page6.addInitScript(() => {
    window.__blobs = { crees: [], rendus: [] };
    const creer = URL.createObjectURL.bind(URL), rendre = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (o) => { const u = creer(o); window.__blobs.crees.push({ u, type: o?.type || "" }); return u; };
    URL.revokeObjectURL = (u) => { window.__blobs.rendus.push(u); return rendre(u); };
  });
  const CAPT6 = process.env.CAPTURES;
  const PDF_ESSAI = Buffer.from("%PDF-1.7\n%âãÏÓ\n1 0 obj\n" + "%".repeat(2000));
  const bouton6 = page6.locator("#ax-bouton");
  const vraiSi = (p) => p.then(() => true, () => false);
  // Une bulle d'Alix de ce texte de plus qu'avant (« La voici. » revient à chaque taille).
  const combien = (t) => page6.evaluate((x) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].filter((b) => b.textContent.replace(/\u00a0/g, " ") === x).length, t);
  const bulleAlix = async (t, timeout = 8000, avant = 0) => vraiSi(page6.waitForFunction(([x, n]) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].filter((b) => b.textContent.replace(/\u00a0/g, " ") === x).length > n, [t, avant], { timeout }));
  const capture6 = (nom, largeur) => CAPT6 ? page6.screenshot({ path: path.join(CAPT6, `alix-lot4-${nom}-${largeur}.png`) }) : null;
  try {
    await page6.goto(ADRESSE + "/gestion/connexion");
    await page6.fill('input[name="email"]', EMAIL);
    await page6.fill('input[name="pass"]', MDP);
    await Promise.all([page6.waitForURL(/\/gestion\/$/), page6.locator('#formulaire [type="submit"]').click()]);
    await page6.waitForFunction(() => typeof S !== "undefined" && S.pret);
    await bouton6.waitFor({ timeout: 5000 });
    // Les étapes écrites sous la carte, dans l'ordre où elles passent.
    await page6.evaluate(() => {
      window.__etapes = [];
      new MutationObserver(() => {
        const t = document.querySelector(".ax-compose .ax-etape")?.textContent || "";
        if (t && window.__etapes.at(-1) !== t) window.__etapes.push(t);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });

    for (const [taille, largeur, hauteur] of [["1440×900", 1440, 900], ["390×844", 390, 844]]) {
      await page6.setViewportSize({ width: largeur, height: hauteur });
      if (await bouton6.getAttribute("aria-expanded") !== "true") await bouton6.click();
      const plus = page6.locator("#ax-plus");
      await plus.waitFor({ timeout: 5000 });
      cas(`${taille} : le plus « Ajouter », à gauche du champ`, await plus.getAttribute("aria-label") === "Ajouter"
        && await page6.evaluate(() => { const l = document.querySelector(".ax-ligne"); return l.firstElementChild.id === "ax-menu-plus" && l.children[1].id === "ax-plus"; }));
      await plus.click();
      await page6.waitForTimeout(250);
      await capture6("menu-plus", largeur);
      const items = await page6.locator("#ax-menu-plus [role=menuitem]").allTextContents();
      cas(`${taille} : son menu : « Prendre une photo », « Joindre un document », le focus sur le premier`, JSON.stringify(items) === JSON.stringify(["Prendre une photo", "Joindre un document"])
        && await page6.evaluate(() => document.activeElement === document.querySelector("#ax-menu-plus [role=menuitem]")));
      await page6.keyboard.press("Escape");
      cas(`${taille} : Échap ferme le menu, le focus revient au plus, le panneau reste ouvert`, await page6.locator("#ax-menu-plus").isHidden()
        && await page6.evaluate(() => document.activeElement?.id === "ax-plus") && await bouton6.getAttribute("aria-expanded") === "true");
      cas(`${taille} : les deux choix du menu : appareil photo et PDF, JPEG, PNG, WebP`, await page6.evaluate(() => {
        const p = document.querySelector('[data-ax-fichier="photo"]'), d = document.querySelector('[data-ax-fichier="document"]');
        return p.accept === "image/*" && p.getAttribute("capture") === "environment" && d.accept === "application/pdf,image/jpeg,image/png,image/webp";
      }));

      // Un type refusé : l'erreur du serveur au-dessus du champ, sans puce.
      await page6.setInputFiles('[data-ax-fichier="document"]', { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("bonjour") });
      const refus = await vraiSi(page6.waitForFunction(() => { const e = document.querySelector(".ax-depot-err"); return e && !e.hidden && e.textContent === "Ce type de fichier n'est pas accepté."; }, null, { timeout: 5000 }));
      cas(`${taille} : un .txt refusé : « Ce type de fichier n'est pas accepté. » au-dessus du champ, sans puce`, refus && await page6.locator(".ax-jointe").count() === 0);
      cas(`${taille} : aucune adresse blob: pour un fichier d'un type non accepté`, await page6.evaluate(() => !window.__blobs.crees.some((c) => !/^image\/(jpeg|png|webp)$/.test(c.type))));

      // Un PDF : sa puce porte son nom ; envoyé avec le texte, la réponse dit son contenu.
      await page6.setInputFiles('[data-ax-fichier="document"]', { name: "mandat-essai.pdf", mimeType: "application/pdf", buffer: PDF_ESSAI });
      const pret = await vraiSi(page6.waitForFunction(() => { const j = document.querySelector(".ax-jointe"); return j && !j.classList.contains("ax-en-depot"); }, null, { timeout: 5000 }));
      cas(`${taille} : le PDF déposé : sa puce « mandat-essai.pdf » et « Retirer », l'erreur effacée`, pret
        && await page6.locator(".ax-jointe .ax-piece-voir").textContent() === "mandat-essai.pdf"
        && await page6.locator(".ax-jointe .ax-piece-x").getAttribute("aria-label") === "Retirer, mandat-essai.pdf" && await page6.locator(".ax-depot-err").isHidden()
        && await page6.locator(".ax-jointe .ax-piece-voir").getAttribute("aria-label") === "mandat-essai.pdf, PDF");
      cas(`${taille} : sans texte, « Envoyer » reste éteint`, await page6.locator(".ax-envoyer").isDisabled());
      const dep = depots6.liste.at(-1);
      cas(`${taille} : le nom part dans l'en-tête X-Nom-Fichier, jamais dans l'adresse`, !!dep && !dep.url.includes("?") && dep.nom === encodeURIComponent("mandat-essai.pdf"), JSON.stringify(dep));
      // La même réponse est déjà dans le fil au second format : on attend une bulle de plus.
      const dejaLu = await combien("J’ai lu « mandat-essai.pdf ». Il parle d’un mandat d’essai.");
      await page6.fill("#ax-champ", "Que dit ce document ?");
      await page6.keyboard.press("Enter");
      const lu = await bulleAlix("J’ai lu « mandat-essai.pdf ». Il parle d’un mandat d’essai.", 8000, dejaLu);
      const recu = piecesAlix.recus.at(-1);
      cas(`${taille} : envoyé avec sa pièce, la réponse dit son contenu`, lu && recu?.pieces?.length === 1 && recu.pieces[0].nom === "mandat-essai.pdf");
      cas(`${taille} : la pièce sous la bulle de Greg (nom, « PDF »), plus de puce`, await page6.evaluate(() => {
        const c = [...document.querySelectorAll(".ax-msg.greg .ax-carte-doc")].at(-1);
        return !!c && c.querySelector(".ax-carte-t").textContent === "mandat-essai.pdf" && c.querySelector(".ax-carte-s").textContent === "PDF";
      }) && await page6.locator(".ax-jointe").count() === 0);

      // Cinq PDF d'un coup : quatre partent, « Quatre pièces au plus. » au-dessus du champ, une seule fois ; retirer une pièce
      // l'efface.
      await page6.setInputFiles('[data-ax-fichier="document"]', [1, 2, 3, 4, 5].map((i) => ({ name: `piece-${i}.pdf`, mimeType: "application/pdf", buffer: PDF_ESSAI })));
      depots6.max = 0;
      const quatre = await vraiSi(page6.waitForFunction(() => document.querySelectorAll(".ax-jointe").length === 4 && !document.querySelector(".ax-en-depot"), null, { timeout: 8000 }));
      cas(`${taille} : les quatre dépôts partent un par un`, quatre && depots6.max === 1, `${depots6.max} en même temps`);
      const err = page6.locator(".ax-depot-err");
      cas(`${taille} : cinq PDF : quatre puces, « Quatre pièces au plus. » au-dessus du champ, lu une fois (role=alert), le plus éteint`, quatre
        && await err.isVisible() && await err.textContent() === "Quatre pièces au plus." && await err.getAttribute("role") === "alert"
        && JSON.stringify(await page6.locator(".ax-jointe .ax-piece-voir").allTextContents()) === JSON.stringify(["piece-1.pdf", "piece-2.pdf", "piece-3.pdf", "piece-4.pdf"])
        && await page6.locator("#ax-plus").isDisabled());
      await page6.locator(".ax-jointe .ax-piece-x").first().click();
      cas(`${taille} : une pièce retirée : le message part, le plus revient`, await err.isHidden() && await page6.locator(".ax-jointe").count() === 3 && await page6.locator("#ax-plus").isEnabled());
      while (await page6.locator(".ax-jointe").count()) await page6.locator(".ax-jointe .ax-piece-x").first().click();

      // Une photo, puis la fiche : 202, la carte et ses étapes, puis « La voici. » et la carte finie. Le dépôt est ralenti :
      // tant que l'id n'est pas revenu, la puce n'ouvre pas d'aperçu.
      const lent = async (route) => { await new Promise((ok) => setTimeout(ok, 1500)); await route.continue(); };
      await page6.route("**/api/gestion/alix/pieces", lent);
      await page6.setInputFiles('[data-ax-fichier="photo"]', { name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer: Buffer.from(JPEG) });
      // Un clic sur la puce pendant le dépôt (le clic de Playwright attendrait qu'elle s'allume).
      await page6.waitForSelector(".ax-jointe.ax-en-depot .ax-piece-voir", { timeout: 3000 });
      await page6.evaluate(() => document.querySelector(".ax-jointe.ax-en-depot .ax-piece-voir").click());
      await page6.waitForTimeout(300);
      const tropTot = await page6.locator(".ax-apercu").count();
      const photoPrete = await vraiSi(page6.waitForFunction(() => { const j = document.querySelector(".ax-jointe"); return j && !j.classList.contains("ax-en-depot"); }, null, { timeout: 5000 }));
      await page6.unroute("**/api/gestion/alix/pieces", lent);
      await page6.locator(".ax-jointe .ax-piece-voir").click();
      const apercuJointe = await vraiSi(page6.locator(".ax-apercu img.ax-ap-photo").waitFor({ state: "attached", timeout: 3000 }));
      const srcJointe = apercuJointe ? await page6.locator(".ax-apercu img.ax-ap-photo").getAttribute("src") : "";
      await page6.keyboard.press("Escape");
      cas(`${taille} : la puce d'un dépôt en cours n'ouvre pas d'aperçu ; revenue, elle l'ouvre sur la route de la pièce, jamais sur le blob`,
        tropTot === 0 && apercuJointe && /^\/api\/gestion\/alix\/pieces\/p[0-9a-f]{24}$/.test(srcJointe || ""), `${tropTot} ${apercuJointe} ${srcJointe}`);
      // Deux relectures du tour en panne (503) : le panneau réessaie, la fiche arrive sans « Pas de réponse ».
      piecesAlix.pannesTour = 2;
      cas(`${taille} : la photo jointe : sa puce « Photo », lue « IMG_0001.jpg, photo »`, photoPrete && await page6.locator(".ax-jointe .ax-piece-voir").textContent() === "Photo"
        && await page6.locator(".ax-jointe .ax-piece-voir").getAttribute("aria-label") === "IMG_0001.jpg, photo");
      await page6.evaluate(() => { window.__etapes = []; });
      const voiciAvant = await combien("La voici.");
      await page6.fill("#ax-champ", "Fais une fiche anonyme de cette villa");
      await page6.keyboard.press("Enter");
      const enCours = await vraiSi(page6.waitForFunction(() => document.querySelector(".ax-compose .ax-etape")?.textContent === "J’écris le texte", null, { timeout: 10000 }));
      cas(`${taille} : la carte en cours, lue « Fiche PDF en cours, J’écris le texte »`, enCours && await page6.locator(".ax-compose").getAttribute("aria-label") === "Fiche PDF en cours, J’écris le texte");
      cas(`${taille} : pendant le tour, « Arrêter » à la place d'« Envoyer »`, await page6.locator(".ax-envoyer").getAttribute("aria-label") === "Arrêter" && await page6.locator(".ax-envoyer").isEnabled());
      await capture6("fiche-en-cours", largeur);
      const finie = await bulleAlix("La voici.", 15000, voiciAvant);
      const etapes = await page6.evaluate(() => window.__etapes);
      cas(`${taille} : la carte de la fiche, ses trois étapes dans l'ordre`, enCours && JSON.stringify(etapes) === JSON.stringify(["Je regarde la photo", "J’écris le texte", "Je mets en page"]));
      await page6.waitForTimeout(400);
      const carte = page6.locator(".ax-msg.alix .ax-carte-doc:not(.ax-compose)").last();
      cas(`${taille} : « La voici. » et la carte finie : « Villa d’essai », « PDF », l'heure dessous`, finie && await page6.locator(".ax-compose").count() === 0
        && await carte.locator(".ax-carte-t").textContent() === "Villa d’essai" && await carte.locator(".ax-carte-s").textContent() === "PDF"
        && await page6.evaluate(() => /\d/.test([...document.querySelectorAll(".ax-msg.alix")].at(-1).querySelector(".ax-meta")?.textContent || "")));
      cas(`${taille} : la photo sous la bulle de Greg, « Voir la photo »`, await page6.evaluate(() => {
        const g = [...document.querySelectorAll(".ax-msg.greg")].at(-1);
        return g.querySelector(".ax-photo-btn")?.getAttribute("aria-label") === "Voir la photo" && !!g.querySelector(".ax-photo-msg");
      }));
      cas(`${taille} : « Envoyer » revient`, await page6.locator(".ax-envoyer").getAttribute("aria-label") === "Envoyer");
      cas(`${taille} : deux relectures en panne, réessayées : pas de « Pas de réponse »`, piecesAlix.pannesTour === 0
        && await page6.evaluate(() => ![...document.querySelectorAll(".ax-msg.greg")].at(-1).querySelector(".ax-echec")));
      cas(`${taille} : la photo envoyée : la bulle lit la route de la pièce ; chaque adresse blob: est rendue`, await page6.evaluate(() => {
        const img = [...document.querySelectorAll(".ax-msg.greg .ax-photo-msg")].at(-1);
        return /^\/api\/gestion\/alix\/pieces\/p[0-9a-f]{24}$/.test(img?.getAttribute("src") || "") && window.__blobs.crees.length > 0
          && window.__blobs.crees.every((c) => window.__blobs.rendus.includes(c.u));
      }));
      await capture6("fiche-finie", largeur);
      // Le même écran en Graphite (app/apparence.css), pour les captures seulement.
      if (CAPT6) {
        await page6.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
        await page6.waitForTimeout(500);
        await capture6("fiche-finie-sombre", largeur);
        await page6.evaluate(() => { delete document.documentElement.dataset.mode; });
      }

      // L'aperçu : la carte l'ouvre, la gestion inerte derrière ; Échap le ferme et rend le focus à la carte.
      await carte.click();
      const ap = page6.locator(".ax-apercu");
      await ap.waitFor({ timeout: 5000 });
      cas(`${taille} : l'aperçu par-dessus la gestion : titre, « PDF », « Télécharger », « Fermer », pas de « Modifier »`,
        await ap.getAttribute("role") === "dialog" && await ap.locator(".ax-ap-t").textContent() === "Villa d’essai" && await ap.locator(".ax-ap-s").textContent() === "PDF"
        && /\/api\/gestion\/alix\/pieces\/[^/?]+\?telecharger=1$/.test(await ap.locator(".ax-ap-tele").getAttribute("href") || "")
        && await ap.locator(".ax-ap-tele").getAttribute("aria-label") === "Télécharger" && await ap.locator(".ax-ap-x").getAttribute("aria-label") === "Fermer"
        && /\/api\/gestion\/alix\/pieces\/[^/?]+$/.test(await ap.locator("iframe.ax-ap-pdf").getAttribute("src") || "")
        && !(await ap.textContent()).includes("Modifier"));
      cas(`${taille} : derrière l'aperçu, la gestion et le panneau sont inertes, le focus est dans l'aperçu`, await page6.evaluate(() =>
        document.getElementById("ax-panneau")?.closest("[inert]") !== null && document.getElementById("plan")?.closest("[inert]") !== null && document.querySelector(".ax-apercu").contains(document.activeElement)));
      const octets = await page6.evaluate(async () => { const r = await fetch(document.querySelector(".ax-ap-tele").href); return [r.status, (await r.text()).slice(0, 5)]; });
      cas(`${taille} : « Télécharger » rend le PDF de la fiche`, octets[0] === 200 && octets[1] === "%PDF-");
      await page6.waitForTimeout(350);
      await capture6("apercu", largeur);
      await page6.keyboard.press("Escape");
      cas(`${taille} : Échap ferme l'aperçu, le focus revient à la carte, le panneau reste ouvert`, await ap.count() === 0
        && await page6.evaluate(() => document.activeElement === [...document.querySelectorAll(".ax-msg.alix .ax-carte-doc")].at(-1))
        && await bouton6.getAttribute("aria-expanded") === "true" && await page6.evaluate(() => !document.getElementById("plan").closest("[inert]") || matchMedia("(max-width:767px)").matches));
      // La photo en grand ; la croix ferme et rend le focus à la vignette.
      await page6.locator(".ax-msg.greg .ax-photo-btn").last().click();
      await ap.waitFor({ timeout: 5000 });
      const grand = await ap.locator("img.ax-ap-photo").count() === 1 && await ap.locator(".ax-ap-t").textContent() === "Photo";
      await ap.locator(".ax-ap-x").click();
      cas(`${taille} : « Voir la photo » : la photo en grand, « Fermer » rend le focus à la vignette`, grand && await ap.count() === 0
        && await page6.evaluate(() => document.activeElement === [...document.querySelectorAll(".ax-msg.greg .ax-photo-btn")].at(-1)));

      // Arrêter : un tour qui ne finit pas ; la carte part, l'attente cesse, sans « Pas de réponse ».
      piecesAlix.sansFin = true;
      await page6.fill("#ax-champ", "Fais une fiche anonyme de la seconde villa");
      await page6.keyboard.press("Enter");
      const compose = await vraiSi(page6.waitForSelector(".ax-compose", { timeout: 8000 }));
      await page6.locator(".ax-envoyer").click();
      const tourArrete = [...piecesAlix.tours.entries()].find(([, t]) => t.sansFin)?.[0];
      await page6.waitForTimeout(2000);
      cas(`${taille} : « Arrêter » retire la carte, l'attente cesse, le tour est arrêté au socle`, compose && await page6.locator(".ax-compose, .ax-ecrit").count() === 0
        && piecesAlix.arretes.includes(tourArrete) && await page6.locator(".ax-envoyer").getAttribute("aria-label") === "Envoyer"
        && await page6.locator(".ax-echec").count() === 0);
      piecesAlix.sansFin = false;
      for (const t of piecesAlix.tours.values()) t.sansFin = false;

      // Trois relectures de suite en panne : « Pas de réponse » sous le message.
      piecesAlix.pannesTour = 3;
      await page6.fill("#ax-champ", "Fais une fiche anonyme de la troisième villa");
      await page6.keyboard.press("Enter");
      const troisPannes = await vraiSi(page6.waitForFunction(() => [...document.querySelectorAll(".ax-msg.greg")].at(-1)?.querySelector(".ax-echec")?.textContent === "Pas de réponse", null, { timeout: 15000 }));
      cas(`${taille} : trois relectures de suite en panne : « Pas de réponse » sous le message`, troisPannes && piecesAlix.pannesTour === 0
        && await page6.locator(".ax-compose, .ax-ecrit").count() === 0 && await page6.locator(".ax-envoyer").getAttribute("aria-label") === "Envoyer");
      piecesAlix.pannesTour = 0;

      // Arrêter avant le 202 : le bouton reste « Arrêter », éteint, jusqu'à la réponse de l'arrêt.
      piecesAlix.attentePost = 2500;
      const arretesAvant = piecesAlix.arretes.length;
      await page6.fill("#ax-champ", "Fais une fiche anonyme de la quatrième villa");
      await page6.keyboard.press("Enter");
      await page6.waitForSelector(".ax-ecrit", { timeout: 3000 });
      // Un clic dans les 350 ms du départ est le second coup d'un double clic sur « Envoyer » : il n'arrête rien.
      await page6.waitForTimeout(400);
      await page6.locator(".ax-envoyer").click();
      const pendant = { label: await page6.locator(".ax-envoyer").getAttribute("aria-label"), eteint: await page6.locator(".ax-envoyer").isDisabled() };
      const revenu = await vraiSi(page6.waitForFunction(() => document.querySelector(".ax-envoyer")?.getAttribute("aria-label") === "Envoyer", null, { timeout: 8000 }));
      cas(`${taille} : Arrêter avant le 202 : « Arrêter » éteint jusqu'à la réponse de l'arrêt, puis « Envoyer » ; le tour arrêté au socle`,
        pendant.label === "Arrêter" && pendant.eteint && revenu && piecesAlix.arretes.length === arretesAvant + 1 && await page6.locator(".ax-ecrit, .ax-compose").count() === 0,
        JSON.stringify(pendant));
      piecesAlix.attentePost = 0;

      // Arrêter un tour que le socle a déjà fini ({arrete: false}) : relu une fois, la fiche s'affiche.
      piecesAlix.sansFin = true;
      piecesAlix.dejaFini = true;
      const voiciAvant2 = await combien("La voici.");
      await page6.fill("#ax-champ", "Fais une fiche anonyme de la cinquième villa");
      await page6.keyboard.press("Enter");
      await vraiSi(page6.waitForSelector(".ax-compose", { timeout: 8000 }));
      await page6.locator(".ax-envoyer").click();
      const montree = await bulleAlix("La voici.", 8000, voiciAvant2);
      cas(`${taille} : Arrêter un tour déjà fini : relu une fois, « La voici. » et sa fiche s'affichent`, montree
        && await page6.evaluate(() => !![...document.querySelectorAll(".ax-msg.alix")].at(-1)?.querySelector(".ax-carte-doc:not(.ax-compose)")));
      piecesAlix.sansFin = false;
      piecesAlix.dejaFini = false;
      for (const t of piecesAlix.tours.values()) t.sansFin = false;

      // Un message avec le mot de passe, sans bien : « avec le mot de passe » ne se dit pas seul, rien dessous.
      piecesAlix.envoi = { nom: "Léa Essai", numero: "+41790000063", sujet: "message", document: null, titre: null, mot_de_passe: true, slug: null, quand: Date.now() / 1000 };
      await bouton6.click();
      await bouton6.click();
      const ligneMdp = page6.locator(".ax-taches .ax-tache", { has: page6.locator(".ax-tache-nom", { hasText: "Envoyer à" }) });
      cas(`${taille} : mot de passe sans titre de bien : rien sous le nom`, await vraiSi(ligneMdp.waitFor({ timeout: 8000 })) && await ligneMdp.locator(".ax-tache-quoi").textContent() === "");

      // La ligne « Envoyer à … ? » : le document dessous ; « Envoyer » : la phrase arrive dans le fil.
      // À 1440, une fiche ; à 390, un message seul, à un numéro sans nom.
      const fiche = largeur === 1440;
      // À 390, un message avec le mot de passe du bien : « Villa d’essai, avec le mot de passe » sous le nom.
      piecesAlix.envoi = fiche ? { nom: "Léa Essai", numero: "+41790000061", sujet: "fiche", document: "Villa d’essai", titre: "Villa d’essai", mot_de_passe: false, slug: null, quand: Date.now() / 1000 }
        : { nom: "", numero: "+41790000062", sujet: "message", document: null, titre: "Villa d’essai", mot_de_passe: true, slug: null, quand: Date.now() / 1000 };
      await bouton6.click();
      await bouton6.click();
      // Sans nom, le numéro lisible (lot 6), comme telephone() de app/socle.js.
      const qui = piecesAlix.envoi.nom || piecesAlix.envoi.numero.replace(/^\+41(\d\d)(\d{3})(\d\d)(\d\d)$/, "+41 $1 $2 $3 $4");
      const ligne = page6.locator(".ax-taches .ax-tache", { has: page6.locator(".ax-tache-nom", { hasText: "Envoyer à" }) });
      // La ligne de l'essai précédent reste jusqu'à la relecture : on attend celle de cet envoi.
      const vue = await vraiSi(page6.waitForFunction(([nom, quoi]) => [...document.querySelectorAll(".ax-taches .ax-tache")].some((t) => t.querySelector(".ax-tache-nom").textContent === nom && t.querySelector(".ax-tache-quoi").textContent === quoi),
        [`Envoyer à ${qui}\u00a0?`, fiche ? "Villa d’essai" : "Villa d’essai, avec le mot de passe"], { timeout: 8000 }));
      cas(`${taille} : la ligne « Envoyer à ${qui} ? », ${fiche ? "le document dessous" : "« Villa d’essai, avec le mot de passe » dessous"}, « Envoyer » et « Annuler »`, vue
        && (await ligne.locator(".ax-tache-nom").textContent()) === `Envoyer à ${qui}\u00a0?` && await ligne.locator(".ax-tache-quoi").textContent() === (fiche ? "Villa d’essai" : "Villa d’essai, avec le mot de passe")
        && JSON.stringify(await ligne.locator(".ax-tache-gestes button").allTextContents()) === JSON.stringify(["Envoyer", "Annuler"]));
      cas(`${taille} : lus « ${fiche ? "Envoyer la fiche" : "Envoyer le message"} à ${qui} » et « Annuler l’envoi à ${qui} »`,
        await ligne.locator('[data-ax-geste="envoyer"]').getAttribute("aria-label") === `${fiche ? "Envoyer la fiche" : "Envoyer le message"} à ${qui}`
        && await ligne.locator('[data-ax-geste="annuler"]').getAttribute("aria-label") === `Annuler l’envoi à ${qui}`);
      await capture6("envoyer-a", largeur);
      // Un échec au socle : la ligne reste avec « Envoyer » et « Annuler », « Pas fait. Réessayez. » dessous.
      piecesAlix.etatEnvoi = "echec";
      await ligne.locator('[data-ax-geste="envoyer"]').click();
      const pasFait = await vraiSi(ligne.locator(".ax-tache-err", { hasText: "Pas fait. Réessayez." }).waitFor({ timeout: 8000 }));
      const sous = pasFait && await page6.evaluate(() => {
        const l = [...document.querySelectorAll(".ax-taches .ax-tache")].find((x) => x.querySelector(".ax-tache-err"));
        return l.querySelector(".ax-tache-err").getBoundingClientRect().top >= l.querySelector(".ax-tache-gestes").getBoundingClientRect().bottom;
      });
      const envoye = piecesAlix.corpsEnvoi.at(-1);
      cas(`${taille} : un échec : la ligne reste, « Envoyer » et « Annuler » actifs, « Pas fait. Réessayez. » sous la ligne`, pasFait && sous
        && JSON.stringify(await ligne.locator(".ax-tache-gestes button:not([disabled])").allTextContents()) === JSON.stringify(["Envoyer", "Annuler"]));
      cas(`${taille} : le geste part avec le quand exact de l'envoi préparé`, Object.keys(envoye || {}).sort().join() === "geste,quand" && envoye.quand === piecesAlix.envoi?.quand,
        JSON.stringify(envoye));
      await capture6("envoyer-echec", largeur);
      piecesAlix.etatEnvoi = null;
      await ligne.locator('[data-ax-geste="envoyer"]').click();
      // Sans nom, la phrase au fil garde le « + » du numéro, comme la ligne et les boutons.
      const trace = await bulleAlix(`J’ai envoyé ${fiche ? "la fiche" : "le message"} à ${qui} sur WhatsApp.`);
      cas(`${taille} : « Envoyer » : la ligne part, la phrase arrive dans le fil`, trace && piecesAlix.gestesEnvoi.at(-1) === "envoyer" && await ligne.count() === 0);

      // Rechargée, la page garde les pièces : le PDF sous la bulle de Greg, la fiche sous « La voici. ».
      await page6.reload();
      await page6.waitForFunction(() => typeof S !== "undefined" && S.pret);
      await bouton6.click();
      const garde = await vraiSi(page6.waitForFunction(() => [...document.querySelectorAll(".ax-msg.greg .ax-carte-doc .ax-carte-t")].some((t) => t.textContent === "mandat-essai.pdf")
        && [...document.querySelectorAll(".ax-msg.alix .ax-carte-doc .ax-carte-t")].some((t) => t.textContent === "Villa d’essai"), null, { timeout: 8000 }));
      cas(`${taille} : rechargé, le PDF reste sous la bulle de Greg et la fiche sous « La voici. »`, garde);
      await page6.evaluate(() => {
        window.__etapes = [];
        new MutationObserver(() => {
          const t = document.querySelector(".ax-compose .ax-etape")?.textContent || "";
          if (t && window.__etapes.at(-1) !== t) window.__etapes.push(t);
        }).observe(document.body, { subtree: true, childList: true, characterData: true });
      });
    }
    cas("documents : sans erreur dans la console", !erreurs6.length || (console.log(erreurs6.join("\n")), false));

    // Un compte hors liste : ni plus ni aperçu.
    await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: [] }));
    await page6.reload();
    await page6.waitForFunction(() => typeof S !== "undefined" && S.pret);
    await page6.waitForTimeout(600);
    cas("hors liste : ni plus ni aperçu", await page6.locator("#ax-plus, .ax-apercu, .ax-menu-plus").count() === 0);
  } finally {
    R2.objets.delete(LISTE_PANNEAU);
    Object.assign(piecesAlix, { actif: false, envoi: null });
    await page6.close();
  }

  // Alix en panneau, lot 5 (plan du 18.12.2026, tâche 7) : ce qu'Alix dit, à 1440×900 puis 390×844. Une liste de six
  // maisons : quatre cartes, le prix seul, « Voir les 6 » ouvre le portefeuille sur le type et la commune. « Lequel ? » :
  // un toucher renvoie le message d'avant avec le bien, la bulle de Greg porte sa puce. « Annuler » : la phrase d'Alix
  // entre au fil, seule. Un message posé au fil entre deux relectures : panneau fermé, le bouton passe en bleu ;
  // jamais deux bulles pour un même id. « Dans les notes ? » Oui : la note part dans Notes sous « Ajoutées par Alix ».
  // La fiche d'un client montre le Suivi de ses traces. Un compte hors liste n'a rien de tout cela. Données d'essai.
  console.log("Alix en panneau : ce qu'Alix dit");
  await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: ["gregory-lyonnet"] }));
  const maisons = donnees().annonces.filter((a) => a.categorie === "Maison" && a.localite === "Marbella" && !a.archivee);
  const essai5 = donnees().annonces.find((a) => a.slug === BIEN_ESSAI.slug);
  Object.assign(listeAlix, { actif: true, fil: [], n: 0, recus: [], liste: maisons.slice(0, 6).map((a) => a.slug), lequel: maisons.slice(0, 2).map((a) => a.slug),
    melee: [...maisons.slice(0, 3), ...donnees().annonces.filter((a) => a.localite !== "Marbella" && !a.archivee).slice(0, 3)].map((a) => a.slug) });
  Object.assign(gestesAlix, { actif: true, bien: essai5.slug, montant: 0, fil: [], n: 0 });
  // La baisse puis l'annulation passent par les gestes du lot 2 : Alix écrit avec sa clé.
  Object.assign(env, { GESTION_ALIX_CLE: gestesAlix.cle, GESTION_ALIX_COMPTES: EMAIL });
  const page7 = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
  const erreurs7 = [];
  page7.on("pageerror", (e) => erreurs7.push(e.message));
  const CAPT7 = process.env.CAPTURES;
  // Chaque capture du lot 5 se fait en clair puis en sombre (Graphite), le mode remis comme il était.
  const capture7 = async (nom, largeur) => {
    if (!CAPT7) return;
    await page7.screenshot({ path: path.join(CAPT7, `alix-lot5-${nom}-${largeur}.png`) });
    const avant = await page7.evaluate(() => { const m = document.documentElement.dataset.mode; document.documentElement.dataset.mode = "sombre"; return m ?? null; });
    await page7.waitForTimeout(150);
    await page7.screenshot({ path: path.join(CAPT7, `sombre-alix-lot5-${nom}-${largeur}.png`) });
    await page7.evaluate((m) => { if (m === null) delete document.documentElement.dataset.mode; else document.documentElement.dataset.mode = m; }, avant);
  };
  const bouton7 = page7.locator("#ax-bouton");
  const vrai7 = (p) => p.then(() => true, () => false);
  const nb7 = (t) => page7.evaluate((x) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].filter((b) => b.textContent.replace(/\u00a0/g, " ") === x).length, t);
  const ecrire7 = async (texte, attendue) => {
    const avant = await nb7(attendue);
    await page7.fill("#ax-champ", texte);
    await page7.keyboard.press("Enter");
    return vrai7(page7.waitForFunction(([t, n]) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].filter((b) => b.textContent.replace(/\u00a0/g, " ") === t).length > n
      && !document.querySelector(".ax-fil-in[aria-busy]") && !document.querySelector(".ax-ecrit"), [attendue, avant], { timeout: 15000 }));
  };
  // La dernière réponse d'Alix de ce texte.
  const reponse7 = (t) => page7.locator(".ax-msg.alix", { has: page7.locator(".ax-bulle", { hasText: t }) }).last();
  const ouvrir7 = async () => { if (await bouton7.getAttribute("aria-expanded") !== "true") await bouton7.click(); await page7.locator("#ax-champ").waitFor({ timeout: 5000 }); };
  const fermer7 = async () => { if (await bouton7.getAttribute("aria-expanded") === "true") await bouton7.click(); };
  // Revenir sur la page : la relecture part tout de suite (comme toutes les 30 s).
  const revenir7 = () => page7.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  let clientEssai = "";
  try {
    await page7.goto(ADRESSE + "/gestion/connexion");
    await page7.fill('input[name="email"]', EMAIL);
    await page7.fill('input[name="pass"]', MDP);
    await Promise.all([page7.waitForURL(/\/gestion\/$/), page7.locator('#formulaire [type="submit"]').click()]);
    await page7.waitForFunction(() => typeof S !== "undefined" && S.pret);
    await bouton7.waitFor({ timeout: 5000 });
    // Un client d'essai, sa recherche et deux traces d'Alix (relance, report), comme « À traiter » les écrit.
    clientEssai = await page7.evaluate(async () => {
      const r = await fetch("/api/gestion/clients/recherches", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
        body: JSON.stringify({ client: { prenom: "Lina", nom: "Essai", telephone: "+41790001111", direct: true }, criteres: { transaction: "vente", types: ["villa"], communes: ["Cologny"] }, suivi: { statut: "active" } }) }).then((x) => x.json());
      RECHERCHES.push(rechercheDepuis(r.recherche));
      return r.recherche.id;
    });
    await ecrireTrace(env, "gregory-lyonnet", clientEssai, "report", "Relance reportée au 20.12.");
    await ecrireTrace(env, "gregory-lyonnet", clientEssai, "relance", "Relancé le 19.12.");

    for (const [taille, largeur, hauteur] of [["1440×900", 1440, 900], ["390×844", 390, 844]]) {
      await page7.setViewportSize({ width: largeur, height: hauteur });
      await page7.evaluate(() => A.aller("portefeuille"));
      await ouvrir7();

      // La liste : quatre cartes, le prix seul, puis « Voir les 6 ».
      const vue = await ecrire7("Mes maisons à Marbella", "En voici six.");
      const rep = reponse7("En voici six.");
      const cartes = rep.locator(".ax-liste .ax-carte");
      cas(`${taille} : six maisons : quatre cartes, puis « Voir les 6 »`, vue && await cartes.count() === 4 && (await rep.locator(".ax-liste .ax-voir").textContent()) === "Voir les\u00a06");
      const premiere = maisons[0];
      cas(`${taille} : chaque carte : la photo, le titre, le prix seul`, (await cartes.first().locator(".ax-carte-t").textContent()) === premiere.titre
        && (await cartes.first().locator(".ax-carte-prix > span").textContent()) === prixAffiche(premiere.prix)
        && JSON.stringify(await cartes.first().locator(".ax-carte-s > span").allTextContents()) === JSON.stringify([premiere.localite, premiere.reference].filter(Boolean))
        && await cartes.first().locator(".ax-carte-photo").count() === 1, JSON.stringify(await cartes.first().locator(".ax-carte-s > span").allTextContents()));
      await cartes.first().focus();
      cas(`${taille} : une carte de la liste au focus clavier : un seul trait bleu, sans contour`, await cartes.first().evaluate((c) => {
        const st = getComputedStyle(c);
        return c.matches(":focus-visible") && st.outlineStyle === "none" && st.borderTopColor !== "rgba(0, 0, 0, 0)";
      }));
      cas(`${taille} : « Voir les 6 » sous la dernière carte, à gauche`, await page7.evaluate(() => {
        const z = [...document.querySelectorAll(".ax-liste")].at(-1), v = z.querySelector(".ax-voir"), c = [...z.querySelectorAll(".ax-carte")].at(-1);
        return v.getBoundingClientRect().top >= c.getBoundingClientRect().bottom && Math.abs(v.getBoundingClientRect().left - c.getBoundingClientRect().left) <= 12;
      }));
      await capture7("liste", largeur);
      await rep.locator(".ax-voir").click();
      const filtre = await vrai7(page7.waitForFunction((slug) => { const b = bienDe(slug); return S.vue === "portefeuille" && S.site === b.site && S.groupe === (GROUPES[b.type] || "Tous") && S.lieu === (lieu(b) === b.commune ? b.commune : ""); }, premiere.slug, { timeout: 5000 }));
      cas(`${taille} : « Voir les 6 » ouvre le portefeuille de Marbella sur le groupe des maisons, sans quartier`, filtre
        && await page7.evaluate((slug) => filtrer().some((b) => b.slug === slug), premiere.slug));
      cas(`${taille} : ${largeur < 768 ? "sur le téléphone, le panneau se rabat" : "le panneau reste ouvert"}`, (await bouton7.getAttribute("aria-expanded")) === (largeur < 768 ? "false" : "true"));
      await capture7("voir-les", largeur);
      await ouvrir7();

      // Une liste mêlée (communes diverses) : « Voir les 6 » l'ouvre en entier, sur place.
      const meles = await ecrire7("Mes biens mêlés", "Six biens mêlés.");
      const repM = reponse7("Six biens mêlés.");
      const avantM = await repM.locator(".ax-liste .ax-carte").count();
      await repM.locator(".ax-liste .ax-voir").click();
      cas(`${taille} : liste mêlée : quatre cartes, « Voir les 6 » les montre toutes sur place, le bouton part`, meles && avantM === 4
        && await repM.locator(".ax-liste .ax-carte").count() === 6 && await repM.locator(".ax-liste .ax-voir").count() === 0
        && (await bouton7.getAttribute("aria-expanded")) === "true");

      // « Lequel ? » : deux cartes à choisir ; un toucher renvoie le message d'avant avec le bien.
      const question = await ecrire7("Envoie la fiche de la maison", "Lequel ?");
      const lequel = reponse7("Lequel ?");
      const choix = lequel.locator(".ax-liste [data-ax-choix]");
      cas(`${taille} : « Lequel ? » : deux cartes à choisir, aucune choisie, sans « Voir les »`, question && await choix.count() === 2
        && await lequel.locator('.ax-carte[aria-current="true"], .ax-voir').count() === 0);
      await capture7("lequel", largeur);
      const avant = listeAlix.recus.length;
      await choix.nth(1).click();
      const repondu = await vrai7(page7.waitForFunction(() => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].some((b) => b.textContent === "Je prépare sa fiche.")
        && !document.querySelector(".ax-ecrit"), null, { timeout: 15000 }));
      const recu = listeAlix.recus.at(-1);
      cas(`${taille} : le toucher renvoie « Envoie la fiche de la maison » avec le bien choisi`, repondu && listeAlix.recus.length === avant + 1
        && recu.texte === "Envoie la fiche de la maison" && recu.bien === maisons[1].slug, JSON.stringify(recu));
      cas(`${taille} : la carte choisie reste marquée, les cartes ouvrent ensuite la fiche`, await lequel.locator('.ax-carte[aria-current="true"]').count() === 1
        && (await lequel.locator('.ax-carte[aria-current="true"] .ax-carte-t').textContent()) === maisons[1].titre
        && await lequel.locator("[data-ax-choix]").count() === 0 && await lequel.locator("[data-ax-bien]").count() === 2);
      cas(`${taille} : le trait de la carte choisie est bleu, un seul`, await page7.evaluate(() => {
        const c = [...document.querySelectorAll('.ax-msg.alix .ax-carte[aria-current="true"]')].at(-1);
        return getComputedStyle(c).borderTopColor === getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().replace(/^#(..)(..)(..)$/, (_, r, g, b) => `rgb(${parseInt(r, 16)}, ${parseInt(g, 16)}, ${parseInt(b, 16)})`);
      }));
      const puce = page7.locator(".ax-msg.greg .ax-puce-bien").last();
      cas(`${taille} : la bulle de Greg porte la puce du bien, « Bien à l’écran : » pour le lecteur d'écran`, await puce.count() === 1
        && (await puce.locator(".ax-contexte-t").textContent()) === "Bien à l’écran\u00a0: " + maisons[1].titre
        && (await puce.locator(".ax-cache").textContent()) === "Bien à l’écran\u00a0: " && await puce.locator(".ax-contexte-img img").count() === 1
        && await page7.evaluate(() => { const c = [...document.querySelectorAll(".ax-msg.greg .ax-puce-bien .ax-cache")].at(-1).getBoundingClientRect(); return c.width <= 1 && c.height <= 1; }));
      await capture7("lequel-choisi", largeur);

      // L'annulation : la phrase d'Alix entre au fil une seule fois, et seule : la carte du bien est juste au-dessus (Julien,
      // 23.12.2026).
      const demande = await ecrire7("Baisse le prix de la villa d'essai à 2 400 000", "Je passe le prix à CHF 2400000 ? Répondez oui pour confirmer.");
      const faite = await ecrire7("oui", "C'est fait.");
      cas(`${taille} : la baisse demandée, puis faite, « Annuler » dessous`, demande && faite && await reponse7("C'est fait.").locator(".ax-annuler").count() === 1);
      // La même phrase est déjà au fil depuis l'autre taille : on en attend une de plus.
      const avantAnn = await page7.evaluate(() => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].filter((b) => b.textContent.replace(/\u00a0/g, " ").startsWith("Le prix ") && b.textContent.includes("est de nouveau")).length);
      await reponse7("C'est fait.").locator(".ax-annuler").click({ timeout: 5000 });
      const entree = await vrai7(page7.waitForFunction((n) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].filter((b) => b.textContent.replace(/\u00a0/g, " ").startsWith("Le prix ") && b.textContent.includes("est de nouveau")).length > n, avantAnn, { timeout: 8000 }));
      const msgAnn = page7.locator(".ax-msg.alix", { has: page7.locator(".ax-bulle", { hasText: "est de nouveau" }) }).last();
      cas(`${taille} : « Annuler » : la phrase d'Alix entre au fil, sans répéter la carte du bien`, entree && await msgAnn.locator(".ax-carte").count() === 0
        && await reponse7("C'est fait.").locator(`.ax-carte[data-ax-bien="${essai5.slug}"]`).count() === 1
        && await page7.locator(".ax-msg.alix .ax-annule").count() >= 1, await msgAnn.locator(".ax-bulle").textContent().catch(() => ""));
      const texteAnn = (await msgAnn.locator(".ax-bulle").textContent()).replace(/\u00a0/g, " ");
      const avantRelu = await nb7(texteAnn);
      await revenir7();
      await page7.waitForTimeout(800);
      cas(`${taille} : relu, la phrase ne fait pas une bulle de plus`, await nb7(texteAnn) === avantRelu);
      cas(`${taille} : « Annulé » une seule fois par message`, await page7.evaluate(() => [...document.querySelectorAll(".ax-gestes")]
        .every((g) => [...g.querySelectorAll(".ax-annule")].filter((s) => s.textContent === "Annulé").length <= 1)));
      await capture7("annulation", largeur);

      // Un message d'Alix posé au fil entre deux relectures : panneau ouvert, il entre une fois.
      const q0 = Math.floor(Date.now() / 1000);
      listeAlix.fil.push({ id: "lx" + largeur + "a", de: "alix", texte: `Une visite est demandée (${largeur}).`, quand: q0 });
      let neufOuvert = false;
      for (let i = 0; i < 8 && !neufOuvert; i++) {
        await revenir7();
        neufOuvert = await vrai7(page7.waitForFunction((t) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].some((b) => b.textContent.replace(/\u00a0/g, " ") === t), `Une visite est demandée (${largeur}).`, { timeout: 1000 }));
      }
      await revenir7();
      await page7.waitForTimeout(800);
      cas(`${taille} : panneau ouvert, le message relu entre une seule fois`, neufOuvert && await nb7(`Une visite est demandée (${largeur}).`) === 1);

      // Panneau fermé : pas de relecture toutes les 30 s (le socle peut dormir) ; le retour sur la page relit une fois et
      // allume le bouton. À 1440, on attend d'abord plus de 30 s pour vérifier qu'aucune relecture ne part.
      await fermer7();
      const allume = (await bouton7.getAttribute("class")).includes("ax-nonlu");
      if (allume) console.log("  lignes en attente : " + JSON.stringify(await page7.locator(".ax-taches .ax-tache-nom").allTextContents()));
      cas(`${taille} : fermé, rien de neuf : le bouton est éteint`, !allume);
      listeAlix.fil.push({ id: "lx" + largeur + "b", de: "alix", texte: `Le mandat est signé (${largeur}).`, quand: q0 + 1 });
      if (largeur >= 768) {
        const relectures = [];
        const compter = (req) => { if (req.url().includes("relire=1")) relectures.push(req.url()); };
        page7.on("request", compter);
        await page7.waitForTimeout(33000);
        page7.off("request", compter);
        cas(`${taille} : panneau fermé, aucune relecture en 33 s, le bouton reste tel quel`, relectures.length === 0
          && !(await bouton7.getAttribute("class")).includes("ax-nonlu"), `${relectures.length} relecture(s)`);
      }
      await revenir7();
      const enBleu = await vrai7(page7.waitForFunction(() => document.getElementById("ax-bouton").classList.contains("ax-nonlu"), null, { timeout: 5000 }));
      cas(`${taille} : panneau fermé, au retour sur la page, le bouton passe en bleu`, enBleu && (await bouton7.getAttribute("aria-label")) === "Alix, nouveau message");
      await capture7("bouton-allume", largeur);
      await ouvrir7();
      await page7.waitForFunction((t) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].some((b) => b.textContent.replace(/\u00a0/g, " ") === t), `Le mandat est signé (${largeur}).`, { timeout: 5000 }).catch(() => {});
      cas(`${taille} : rouvert, le message est là une fois, le bouton est éteint`, await nb7(`Le mandat est signé (${largeur}).`) === 1 && !(await bouton7.getAttribute("class")).includes("ax-nonlu"));

      // « Dans les notes ? » : la question d'Alix dans « À traiter » ; Oui : la phrase au fil, la note dans Notes.
      const noteTexte = `Visite chez Lina Essai jeudi à 10 h (${largeur})`;
      listeAlix.fil.push({ id: "ln" + largeur + "g", de: "greg", texte: noteTexte, quand: q0 + 2 }, { id: "ln" + largeur + "a", de: "alix", texte: "Je le mets dans les notes ?", quand: q0 + 3 });
      const tache = page7.locator(".ax-taches .ax-tache-note");
      // Une lecture partie avant la question rend l'ancien fil, et la page n'en lance pas une seconde pendant ce temps : on relit.
      let vueTache = false;
      for (let i = 0; i < 8 && !vueTache; i++) { await revenir7(); vueTache = await vrai7(tache.waitFor({ state: "attached", timeout: 1000 })); }
      if (vueTache && await page7.locator('.ax-taches-t[aria-expanded="false"]').count()) await page7.locator(".ax-taches-t").click();
      cas(`${taille} : « Dans les notes ? » dans « À traiter », le texte dessous, Oui et Non à droite`, vueTache
        && (await tache.locator(".ax-tache-nom").textContent()) === "Dans les notes\u00a0?" && (await tache.locator(".ax-tache-quoi").textContent()) === noteTexte
        && JSON.stringify(await tache.locator(".ax-oui-non button").allTextContents()) === JSON.stringify(["Oui", "Non"])
        && await tache.locator('[data-ax-geste="oui"]').getAttribute("aria-label") === "Oui, dans les notes"
        && await tache.locator('[data-ax-geste="non"]').getAttribute("aria-label") === "Non, ne rien noter");
      // La note se lit en entier, sur plusieurs lignes s'il le faut : Oui et Non restent à la hauteur de la question.
      cas(`${taille} : Oui et Non sur la ligne, à droite du texte, à la hauteur de la question`, await page7.evaluate(() => {
        const t = document.querySelector(".ax-taches .ax-tache-note"), l = t.querySelector(".ax-tache-l").getBoundingClientRect(), o = t.querySelector(".ax-oui-non").getBoundingClientRect();
        const n = t.querySelector(".ax-tache-nom").getBoundingClientRect(), q = t.querySelector(".ax-tache-quoi");
        return o.left >= l.right - 1 && Math.abs((o.top + o.bottom) / 2 - (n.top + n.bottom) / 2) <= 4 && q.scrollWidth <= q.clientWidth + 1;
      }));
      await capture7("dans-les-notes", largeur);
      await tache.locator('[data-ax-geste="oui"]').click();
      const noteFaite = await vrai7(page7.waitForFunction((t) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].some((b) => b.textContent.replace(/\u00a0/g, " ") === `Je l’ai mis dans les notes : « ${t} »`), noteTexte, { timeout: 8000 }));
      cas(`${taille} : Oui : la ligne part, « Je l’ai mis dans les notes : « … » » arrive dans le fil`, noteFaite && await tache.count() === 0);

      // Notes : « Ajoutées par Alix » au-dessus des notes d'Alix, dans la colonne de la liste.
      if (largeur < 768) await fermer7();
      await page7.evaluate(() => A.aller("notes"));
      if (largeur < 768) await page7.locator('.n-tel-dos [data-a="n-dossier"][data-v="tout"]').click();
      const groupe = page7.locator(".ax-n-alix").first();
      // Notes relit ses changements chaque seconde : la note d'Alix y arrive.
      const titre = await vrai7(page7.waitForFunction((t) => [...document.querySelectorAll(".ax-n-alix .n-ln-nom")].some((n) => n.textContent === t), noteTexte, { timeout: 8000 }));
      const nomsAlix = titre ? await groupe.locator(".n-ln .n-ln-nom").allTextContents() : [];
      if (!titre || !nomsAlix.includes(noteTexte) || nomsAlix.length !== (largeur < 768 ? 2 : 1)) console.log("  notes d'Alix vues : " + JSON.stringify(nomsAlix));
      cas(`${taille} : Notes : « Ajoutées par Alix » au-dessus des notes d'Alix`, titre && (await groupe.locator(".n-sec-t").textContent()) === "Ajoutées par Alix"
        && nomsAlix.includes(noteTexte) && nomsAlix.length === (largeur < 768 ? 2 : 1), JSON.stringify(nomsAlix));
      cas(`${taille} : chaque note d'Alix porte l'étoile « Par Alix »`, await groupe.locator(".n-ln").count() >= 1
        && await groupe.locator(".n-ln").evaluateAll((ls) => ls.every((l) => l.querySelectorAll(".n-ln-t .ax-trace-alix[aria-label='Par Alix']").length === 1)));
      cas(`${taille} : les autres notes restent rangées par date`, await page7.evaluate(() => [...document.querySelectorAll("#n-liste > .n-sec:not(.ax-n-alix) .n-sec-t, #n-sections > .n-sec:not(.ax-n-alix) .n-sec-t")].every((t) => t.textContent !== "Ajoutées par Alix")));
      await capture7("notes", largeur);

      // Contacts : la fiche du client, « Suivi » et ses traces, l'étoile et « Par Alix ».
      await page7.evaluate((id) => A["voir-recherche"](id), clientEssai);
      const suivi = page7.locator(".cp-cols > .ax-c-suivi");
      const vuSuivi = await vrai7(suivi.waitFor({ timeout: 8000 }));
      const traces = vuSuivi ? await page7.evaluate(() => [...document.querySelectorAll(".ax-c-suivi .ax-trace")].map((t) => ({ t: t.querySelector(".ax-trace-t").textContent, alix: t.querySelector(".ax-trace-alix").getAttribute("aria-label") }))) : [];
      cas(`${taille} : Contacts : « Suivi » et les deux traces, la plus récente d'abord, l'étoile « Par Alix »`, vuSuivi && (await suivi.locator("h2").textContent()) === "Suivi"
        && JSON.stringify(traces.map((x) => x.t)) === JSON.stringify(["Relancé le 19.12.", "Relance reportée au 20.12."]) && traces.every((x) => x.alix === "Par Alix"), JSON.stringify(traces));
      const heures = await page7.evaluate(() => [...document.querySelectorAll(".ax-c-suivi .ax-trace-q")].map((q) => q.textContent.replace(/\u00a0/g, " ")));
      cas(`${taille} : une trace qui porte sa date : l'heure seule dans la colonne`, heures.length === 2 && heures.every((h) => /^\d\d h \d\d$/.test(h)), JSON.stringify(heures));
      cas(`${taille} : le Suivi sous « Sa recherche », à l'écart des blocs voisins`, await page7.evaluate(() => {
        const s = document.querySelector(".ax-c-suivi").getBoundingClientRect(), r = document.querySelector(".cp-recherche").getBoundingClientRect();
        const b = document.querySelector(".cp-biens-bloc")?.getBoundingClientRect();
        return s.top - r.bottom >= 16 && (!b || b.top - s.bottom >= 16 || b.top < r.top);
      }));
      await page7.waitForTimeout(500);
      await capture7("contacts", largeur);
      await page7.evaluate(() => A.aller("portefeuille"));
    }
    cas("ce qu'Alix dit : sans erreur dans la console", !erreurs7.length || (console.log(erreurs7.join("\n")), false));

    // Un compte hors liste : Contacts et Notes comme aujourd'hui, ni Suivi ni « Ajoutées par Alix ».
    await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: [] }));
    await page7.setViewportSize({ width: 1440, height: 900 });
    await page7.reload();
    await page7.waitForFunction(() => typeof S !== "undefined" && S.pret);
    await page7.waitForTimeout(600);
    await page7.evaluate((id) => A["voir-recherche"](id), clientEssai);
    await page7.locator(".cp-cols").waitFor({ timeout: 5000 });
    await page7.waitForTimeout(600);
    const sansSuivi = await page7.locator(".ax-c-suivi").count() === 0;
    await page7.evaluate(() => A.aller("notes"));
    await page7.locator("#n-liste .n-ln").first().waitFor({ timeout: 8000 }).catch(() => {});
    await page7.waitForTimeout(600);
    cas("hors liste : ni bouton, ni Suivi dans Contacts, ni « Ajoutées par Alix » dans Notes", sansSuivi && await page7.locator("#ax-bouton, .ax-n-alix").count() === 0
      && await page7.evaluate(() => typeof window.AlixPanneau === "undefined"));
  } finally {
    R2.objets.delete(LISTE_PANNEAU);
    Object.assign(listeAlix, { actif: false });
    Object.assign(gestesAlix, { actif: false });
    delete env.GESTION_ALIX_CLE;
    delete env.GESTION_ALIX_COMPTES;
    if (clientEssai) await page7.evaluate((id) => fetch("/api/gestion/clients/recherches/" + id, { method: "DELETE", credentials: "same-origin" }), clientEssai).catch(() => {});
    await page7.close();
  }

  // Alix en panneau, lot 6 (plan du 18.12.2026, tâches 1 à 3) : la loupe cherche dans le fil chargé ; un message écrit
  // sans réseau reste avec « Pas envoyé » et repart au retour du réseau ; les numéros se lisent « +41 79 000 11 11 ».
  // Données d'essai seulement.
  console.log("Alix en panneau : la recherche dans le fil, « Pas envoyé », les numéros");
  await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: ["gregory-lyonnet"] }));
  {
    const hier = Math.floor(Date.now() / 1000) - 86400;
    traceAlix.fil = []; // les traces du lot 3 restent sinon dans le fil, et le compte des messages avec elles
    Object.assign(rechercheAlix, { actif: true, fil: [
      { id: "s1", de: "greg", texte: "Des biens à Cologny ?", quand: hier + 120 },
      { id: "s2", de: "alix", texte: "Deux villas à COLOGNY, une à Vandœuvres.", quand: hier + 180 },
      { id: "s3", de: "alix", texte: "Voici la fiche de l’appartement.", quand: hier + 240 },
    ] });
    // La carte de « s3 », rangée comme la gestion la range : le bien d'essai, à Cologny.
    const { rangerCartes } = await import(pathToFileURL(path.join(SITE, "gestion", "alix-cartes.mjs")));
    await rangerCartes({ RECHERCHES: D1 }, "gregory-lyonnet", "s3", "cartes", [{ genre: "bien", ref: BIEN_ESSAI.slug }]);
  }
  // Un contexte à part : un second onglet s'y ouvre.
  const page8 = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const erreurs8 = [];
  page8.on("pageerror", (e) => erreurs8.push(e.message));
  const CAPT8 = process.env.CAPTURES;
  const capture8 = async (nom, largeur) => {
    if (!CAPT8) return;
    await page8.screenshot({ path: path.join(CAPT8, `alix-lot6-${nom}-${largeur}.png`) });
    const avant = await page8.evaluate(() => { const m = document.documentElement.dataset.mode; document.documentElement.dataset.mode = "sombre"; return m ?? null; });
    await page8.waitForTimeout(150);
    await page8.screenshot({ path: path.join(CAPT8, `sombre-alix-lot6-${nom}-${largeur}.png`) });
    await page8.evaluate((m) => { if (m === null) delete document.documentElement.dataset.mode; else document.documentElement.dataset.mode = m; }, avant);
  };
  const vrai8 = (p) => p.then(() => true, () => false);
  const sansNbsp = (t) => String(t ?? "").replace(/\u00a0/g, " ");
  // Les messages du fil qu'on voit (ni cachés, ni dans un jour caché).
  const visibles8 = () => page8.evaluate(() => [...document.querySelectorAll(".ax-fil-in .ax-msg")].filter((m) => m.offsetParent !== null && !m.querySelector(".ax-ecrit")).map((m) => (m.querySelector(".ax-bulle")?.textContent ?? "").replace(/\u00a0/g, " ")));
  const statut8 = () => page8.evaluate(() => document.querySelector(".ax-fil-q [role=status]")?.textContent ?? null);
  const ctx8 = page8.context();
  let idPart = null, idClient = null;
  try {
    await page8.goto(ADRESSE + "/gestion/connexion");
    await page8.fill('input[name="email"]', EMAIL);
    await page8.fill('input[name="pass"]', MDP);
    await Promise.all([page8.waitForURL(/\/gestion\/$/), page8.locator('#formulaire [type="submit"]').click()]);
    await page8.waitForFunction(() => typeof S !== "undefined" && S.pret);
    const bouton8 = page8.locator("#ax-bouton");
    await bouton8.waitFor({ timeout: 5000 });

    for (const [largeur, hauteur] of [[1440, 900], [390, 844]]) {
      const taille = `${largeur}×${hauteur}`;
      await page8.setViewportSize({ width: largeur, height: hauteur });
      await page8.waitForTimeout(200);
      if (await bouton8.getAttribute("aria-expanded") !== "true") await bouton8.click();
      await page8.locator(".ax-fil-in .ax-msg").nth(4).waitFor({ timeout: 5000 });
      await page8.waitForTimeout(400);
      const loupe = page8.locator("#ax-loupe");
      cas(`${taille} : la loupe « Rechercher dans le fil », à gauche du bouton d'Alix, à la même hauteur`, await loupe.count() === 1
        && await loupe.getAttribute("aria-label") === "Rechercher dans le fil" && await loupe.getAttribute("aria-expanded") === "false"
        && await page8.evaluate(() => { const l = document.getElementById("ax-loupe").getBoundingClientRect(), b = document.getElementById("ax-bouton").getBoundingClientRect();
          return l.right <= b.left && b.left - l.right <= 16 && Math.abs((l.top + l.bottom) / 2 - (b.top + b.bottom) / 2) < 1.5; }));

      // loupe_lettres : un clic, puis les lettres tout de suite.
      await loupe.click();
      await page8.keyboard.type("col");
      cas(`${taille} : loupe_lettres : clic sur la loupe puis « col » sans attente : le champ vaut « col »`, await page8.inputValue("#ax-fil-q").catch(() => null) === "col");
      // loupe_filtre
      await page8.fill("#ax-fil-q", "cologny");
      await page8.waitForTimeout(150);
      const vus = await visibles8();
      cas(`${taille} : loupe_filtre : « cologny » : trois messages (dont « COLOGNY » et une carte), deux mots surlignés dans les bulles`, vus.length === 3
        && await page8.locator(".ax-bulle mark.ax-trouve").count() === 2 && sansNbsp(await statut8()) === "3 messages"
        && JSON.stringify(await page8.locator(".ax-bulle mark.ax-trouve").allTextContents()) === JSON.stringify(["Cologny", "COLOGNY"]), JSON.stringify(vus));
      cas(`${taille} : pendant la recherche : le fil ne s'annonce plus, « À traiter » s'efface, la loupe devient « Fermer la recherche »`,
        await page8.getAttribute(".ax-fil-in", "aria-live") === "off" && await loupe.getAttribute("aria-label") === "Fermer la recherche"
        && await loupe.getAttribute("aria-expanded") === "true" && await page8.locator(".ax-taches").isHidden()
        && await page8.getAttribute("#ax-fil-q", "type") === "search" && await page8.getAttribute("#ax-fil-q", "placeholder") === "Rechercher dans le fil"
        && await page8.getAttribute("#ax-fil-q", "aria-label") === "Rechercher dans le fil");
      cas(`${taille} : un seul cadre bleu : l'anneau du champ, l'input sans contour`, await page8.evaluate(() => {
        const i = document.getElementById("ax-fil-q"), q = i.closest(".ax-fil-q");
        return getComputedStyle(i).outlineStyle === "none" && getComputedStyle(q).boxShadow !== "none";
      }));
      await capture8("recherche", largeur);
      // loupe_accents
      await page8.fill("#ax-fil-q", "vandoeuvres");
      await page8.waitForTimeout(150);
      cas(`${taille} : loupe_accents : « vandoeuvres » trouve « Vandœuvres »`, JSON.stringify(await visibles8()) === JSON.stringify(["Deux villas à COLOGNY, une à Vandœuvres."])
        && (await page8.locator(".ax-bulle mark.ax-trouve").allTextContents()).join() === "Vandœuvres" && sansNbsp(await statut8()) === "1 message");
      await page8.fill("#ax-fil-q", "l'appartement");
      await page8.waitForTimeout(150);
      cas(`${taille} : loupe_apostrophe : l'apostrophe droite trouve « l’appartement »`, JSON.stringify(await visibles8()) === JSON.stringify(["Voici la fiche de l’appartement."]));
      // loupe_aucun
      await page8.fill("#ax-fil-q", "zzz");
      await page8.waitForTimeout(150);
      cas(`${taille} : loupe_aucun : « zzz » : « Aucun message » dans le fil et lu`, (await visibles8()).length === 0
        && await page8.locator(".ax-fil-vide", { hasText: "Aucun message" }).isVisible() && await statut8() === "Aucun message"
        && await page8.evaluate(() => [...document.querySelectorAll(".ax-jour-l")].every((j) => j.offsetParent === null)));
      await capture8("aucun", largeur);
      // loupe_echap
      await page8.keyboard.press("Escape");
      await page8.waitForTimeout(150);
      cas(`${taille} : loupe_echap : Échap : le fil entier, sans surlignage, le focus sur la loupe, le panneau ouvert`, (await visibles8()).length === 5
        && await page8.locator("mark.ax-trouve, .ax-fil-q").count() === 0 && await page8.evaluate(() => document.activeElement?.id === "ax-loupe")
        && await bouton8.getAttribute("aria-expanded") === "true" && await page8.getAttribute(".ax-fil-in", "aria-live") === "polite"
        && await page8.locator(".ax-fil-vide").count() === 0 && await loupe.getAttribute("aria-label") === "Rechercher dans le fil");
      // La croix (la loupe ouverte) ferme aussi.
      await loupe.click();
      await page8.keyboard.type("bonjour");
      await loupe.click();
      cas(`${taille} : la croix ferme la recherche, le focus reste sur la loupe`, await page8.locator(".ax-fil-q").count() === 0 && (await visibles8()).length === 5
        && await page8.evaluate(() => document.activeElement?.id === "ax-loupe"));
      // loupe_fermee_avec_panneau
      await loupe.click();
      await page8.keyboard.type("zzz");
      await bouton8.click();
      await page8.waitForTimeout(400);
      await bouton8.click();
      await page8.locator(".ax-fil-in .ax-msg").nth(4).waitFor({ timeout: 5000 });
      await page8.waitForTimeout(300);
      cas(`${taille} : loupe_fermee_avec_panneau : rouvert, plus de recherche, le fil entier`, await page8.locator(".ax-fil-q").count() === 0 && (await visibles8()).length === 5
        && await loupe.getAttribute("aria-expanded") === "false");
    }
    await page8.setViewportSize({ width: 1440, height: 900 });
    await page8.waitForTimeout(200);

    // Tâche 2 : « Pas envoyé ».
    const recus = () => conversationAlix.recus.length;
    const reponses = () => page8.evaluate((t) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].filter((b) => b.textContent.replace(/\u00a0/g, " ") === t).length, conversationAlix.reponse);
    const attendreReponses = (n) => vrai8(page8.waitForFunction(([t, k]) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].filter((b) => b.textContent.replace(/\u00a0/g, " ") === t).length >= k
      && !document.querySelector(".ax-fil-in[aria-busy]") && !document.querySelector(".ax-ecrit"), [conversationAlix.reponse, n], { timeout: 15000 }));
    const bulleGreg = (t) => page8.locator(".ax-msg.greg", { has: page8.locator(".ax-bulle", { hasText: t }) });
    if (await bouton8.getAttribute("aria-expanded") !== "true") await bouton8.click();
    await page8.waitForTimeout(400);
    const avant = recus(), r0 = await reponses();
    await ctx8.setOffline(true);
    await page8.fill("#ax-champ", "Message hors ligne essai");
    await page8.keyboard.press("Enter");
    await page8.waitForTimeout(500);
    const m1 = bulleGreg("Message hors ligne essai");
    cas("hors_ligne_pas_envoye : la bulle grise, « Pas envoyé » et « Réessayer » dessous, aucun POST", await m1.count() === 1
      && await m1.evaluate((e) => e.classList.contains("ax-echoue")) && (await m1.locator(".ax-echec").textContent()) === "Pas envoyé"
      && (await m1.locator("button").textContent()) === "Réessayer" && sansNbsp(await m1.locator("button").getAttribute("aria-label")) === "Réessayer : Message hors ligne essai"
      && recus() === avant && await page8.locator(".ax-ecrit").count() === 0 && await page8.inputValue("#ax-champ") === "");
    await page8.setViewportSize({ width: 390, height: 844 });
    await page8.waitForTimeout(300);
    await capture8("pas-envoye", 390);
    await page8.setViewportSize({ width: 1440, height: 900 });
    await page8.waitForTimeout(200);
    await capture8("pas-envoye", 1440);
    // retour_reseau_renvoie
    await ctx8.setOffline(false);
    const revenu = await attendreReponses(r0 + 1);
    await page8.waitForTimeout(800);
    cas("retour_reseau_renvoie : au retour du réseau, un seul POST, la réponse arrive, la marque part", revenu && recus() === avant + 1
      && conversationAlix.recus.at(-1)?.texte === "Message hors ligne essai" && await m1.count() === 1 && !(await m1.evaluate((e) => e.classList.contains("ax-echoue")))
      && await m1.locator(".ax-echec, button").count() === 0);
    // deux_hors_ligne_dans_l_ordre
    const avant2 = recus(), r2 = await reponses();
    await ctx8.setOffline(true);
    for (const t of ["Hors ligne A essai", "Hors ligne B essai"]) { await page8.fill("#ax-champ", t); await page8.keyboard.press("Enter"); }
    await page8.waitForTimeout(300);
    const deux = await page8.locator(".ax-msg.greg.ax-echoue").count();
    await ctx8.setOffline(false);
    const lesDeux = await attendreReponses(r2 + 2);
    await page8.waitForTimeout(800);
    cas("deux_hors_ligne_dans_l_ordre : deux marques, puis A puis B, une fois chacun", deux === 2 && lesDeux && recus() === avant2 + 2
      && JSON.stringify(conversationAlix.recus.slice(-2).map((x) => x.texte)) === JSON.stringify(["Hors ligne A essai", "Hors ligne B essai"])
      && await page8.locator(".ax-msg.greg.ax-echoue").count() === 0);
    // reessayer : en ligne, la marque encore là (le retour du réseau n'a pas été vu) : un clic, un POST.
    await ctx8.setOffline(true);
    await page8.fill("#ax-champ", "À réessayer essai");
    await page8.keyboard.press("Enter");
    await page8.waitForTimeout(300);
    await page8.evaluate(() => Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false }));
    const avant3 = recus(), r3 = await reponses();
    await ctx8.setOffline(false);
    await page8.waitForTimeout(1000);
    await page8.evaluate(() => { delete navigator.onLine; });
    const resteMarque = await bulleGreg("À réessayer essai").evaluate((e) => e.classList.contains("ax-echoue")) && recus() === avant3;
    await bulleGreg("À réessayer essai").locator("button", { hasText: "Réessayer" }).click();
    const reessaye = await attendreReponses(r3 + 1);
    await page8.waitForTimeout(500);
    cas("reessayer : en ligne, la marque encore là : un clic, un POST, la réponse arrive", resteMarque && reessaye && recus() === avant3 + 1
      && conversationAlix.recus.at(-1)?.texte === "À réessayer essai" && await page8.locator(".ax-msg.greg.ax-echoue").count() === 0);
    // panne_serveur_pas_de_reponse
    conversationAlix.panne = true;
    const avant4 = recus();
    await page8.fill("#ax-champ", "Panne serveur essai");
    await page8.keyboard.press("Enter");
    await vrai8(bulleGreg("Panne serveur essai").locator(".ax-echec", { hasText: "Pas de réponse" }).waitFor({ timeout: 8000 }));
    conversationAlix.panne = false;
    await page8.evaluate(() => window.dispatchEvent(new Event("online")));
    await page8.waitForTimeout(1500);
    cas("panne_serveur_pas_de_reponse : 503 en ligne : « Pas de réponse » et « Réessayer », aucun renvoi au retour d'online", recus() === avant4 + 1
      && (await bulleGreg("Panne serveur essai").locator(".ax-echec").textContent()) === "Pas de réponse"
      && await bulleGreg("Panne serveur essai").evaluate((e) => !e.classList.contains("ax-echoue")) && (await bulleGreg("Panne serveur essai").locator("button").allTextContents()).join() === "Réessayer");
    // Le réseau tombe après l'envoi : Alix a pu recevoir le message et agir, il ne repart jamais seul.
    const avant5 = recus();
    await page8.route("**/api/gestion/alix/conversation", async (r) => {
      if (r.request().method() !== "POST") return r.continue();
      await r.fetch();
      await ctx8.setOffline(true);
      await r.abort("internetdisconnected");
    });
    await page8.fill("#ax-champ", "Coupé en route essai");
    await page8.keyboard.press("Enter");
    await vrai8(bulleGreg("Coupé en route essai").locator(".ax-echec").waitFor({ timeout: 8000 }));
    await page8.unroute("**/api/gestion/alix/conversation");
    await ctx8.setOffline(false);
    await page8.waitForTimeout(1500);
    cas("coupe_en_route : le message déjà parti dit « Pas de réponse », « Réessayer » dessous, et ne repart pas seul", recus() === avant5 + 1
      && (await bulleGreg("Coupé en route essai").locator(".ax-echec").textContent()) === "Pas de réponse" && (await bulleGreg("Coupé en route essai").locator("button").allTextContents()).join() === "Réessayer");
    // La relecture du 22.12.2026. Un message attend encore pendant que la réponse au premier s'écrit mot à mot.
    const reponseCourte = conversationAlix.reponse;
    conversationAlix.reponse = Array.from({ length: 45 }, (_, i) => "mot" + i).join(" ");
    const enTrainDEcrire = () => vrai8(page8.waitForFunction(() => document.querySelector(".ax-fil-in[aria-busy]") && !document.querySelector(".ax-ecrit"), null, { timeout: 8000 }));
    const auCalme = () => vrai8(page8.waitForFunction(() => !document.querySelector(".ax-fil-in[aria-busy], .ax-ecrit, .ax-echoue"), null, { timeout: 40000 }));
    const deuxHorsLigne = async (a, b) => {
      await ctx8.setOffline(true);
      for (const t of [a, b]) { await page8.fill("#ax-champ", t); await page8.keyboard.press("Enter"); }
      await ctx8.setOffline(false);
      return enTrainDEcrire();
    };
    const textesDepuis = (n) => conversationAlix.recus.slice(n).map((x) => x.texte).join();
    let depuis = recus();
    await deuxHorsLigne("Flux A essai", "Flux B essai");
    await bulleGreg("Flux B essai").locator("button", { hasText: "Réessayer" }).click();
    await auCalme();
    await page8.waitForTimeout(500);
    cas("reessayer_pendant_la_reponse : chacun part une seule fois", textesDepuis(depuis) === "Flux A essai,Flux B essai", textesDepuis(depuis));
    depuis = recus();
    await deuxHorsLigne("Flux D essai", "Flux E essai");
    await page8.fill("#ax-champ", "Flux F essai");
    await page8.keyboard.press("Enter");
    const calme = await auCalme();
    await page8.waitForTimeout(500);
    cas("ecrire_pendant_la_reponse : un tour à la fois, dans l'ordre où ils ont été écrits", calme && textesDepuis(depuis) === "Flux D essai,Flux E essai,Flux F essai", textesDepuis(depuis));
    conversationAlix.reponse = reponseCourte;
    // Alix finit de répondre pendant une recherche : le curseur y reste.
    await page8.fill("#ax-champ", "Curseur essai");
    await page8.keyboard.press("Enter");
    await page8.click("#ax-loupe");
    await page8.keyboard.type("cur");
    await auCalme();
    await page8.waitForTimeout(300);
    await page8.keyboard.type("seur");
    cas("loupe_garde_le_curseur : la réponse finie, la frappe reste dans la recherche", await page8.inputValue("#ax-fil-q") === "curseur" && await page8.inputValue("#ax-champ") === "");
    await page8.keyboard.press("Escape");
    // « Lequel ? » en réponse au premier de deux messages repartis : le bien choisi va avec le premier.
    const deuxBiens = donnees().annonces.filter((a) => a.localite === "Marbella" && !a.archivee).slice(0, 2).map((a) => a.slug);
    Object.assign(listeAlix, { actif: true, fil: [], lequel: deuxBiens });
    await ctx8.setOffline(true);
    for (const t of ["Envoie la fiche de la maison", "Autre demande essai"]) { await page8.fill("#ax-champ", t); await page8.keyboard.press("Enter"); }
    await ctx8.setOffline(false);
    await vrai8(page8.locator(".ax-msg.alix .ax-bulle", { hasText: /^Bien\.$/ }).last().waitFor({ timeout: 10000 }));
    await auCalme();
    await page8.locator("[data-ax-choix]").first().click();
    await page8.waitForTimeout(800);
    cas("lequel_du_bon_message : le bien choisi repart avec le message qui a posé la question", conversationAlix.recus.at(-1)?.texte === "Envoie la fiche de la maison"
      && conversationAlix.recus.at(-1)?.bien === deuxBiens[0], JSON.stringify(conversationAlix.recus.at(-1)));
    await auCalme();
    Object.assign(listeAlix, { actif: false, fil: [] });
    // Le fil relu : le message pas envoyé reste à sa fin, avec sa marque, puis repart au retour sur la page.
    const rouvrir8 = async () => { await bouton8.click(); await page8.waitForTimeout(400); await bouton8.click(); await page8.waitForTimeout(900); };
    const marque = (t) => bulleGreg(t).evaluateAll((l) => l.map((e) => e.classList.contains("ax-echoue") && e.querySelector("button")?.textContent === "Réessayer" && e.offsetParent !== null).join());
    depuis = recus();
    await page8.evaluate(() => Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false }));
    await page8.fill("#ax-champ", "Relu essai");
    await page8.keyboard.press("Enter");
    await rouvrir8();
    const relu8 = [await marque("Relu essai"), recus() - depuis];
    await page8.evaluate(() => { delete navigator.onLine; document.dispatchEvent(new Event("visibilitychange")); });
    await auCalme();
    await page8.waitForTimeout(300);
    cas("pas_envoye_apres_relecture : la bulle et « Réessayer » restent, un seul envoi au retour", relu8.join() === "true,0" && textesDepuis(depuis) === "Relu essai", `${relu8} ${textesDepuis(depuis)}`);
    // Le fil jamais lu : même chose (sans les messages « Pas de réponse » d'avant, gardés dans le navigateur).
    await page8.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes(":alix:")) localStorage.removeItem(k); });
    await page8.reload();
    await page8.waitForFunction(() => typeof S !== "undefined" && S.pret);
    await bouton8.waitFor({ timeout: 5000 });
    await page8.waitForTimeout(500);
    await ctx8.setOffline(true);
    if (await bouton8.getAttribute("aria-expanded") !== "true") await bouton8.click();
    await page8.locator(".ax-fil-vide", { hasText: "Pas de réponse" }).waitFor({ timeout: 5000 });
    depuis = recus();
    await page8.fill("#ax-champ", "Jamais lu essai");
    await page8.keyboard.press("Enter");
    await rouvrir8();
    const jamais = [await marque("Jamais lu essai"), recus() - depuis];
    await ctx8.setOffline(false);
    await page8.waitForTimeout(300);
    await auCalme();
    cas("pas_envoye_fil_jamais_lu : la bulle et « Réessayer » restent, un seul envoi au retour", jamais.join() === "true,0" && textesDepuis(depuis) === "Jamais lu essai", `${jamais} ${textesDepuis(depuis)}`);
    // Les défauts du 22.12.2026 (simulations avant l'ouverture) : un message ne disparaît ni à la relecture, ni avec la
    // session, ni avec la page.
    const recharger8 = async (p) => { await p.waitForFunction(() => typeof S !== "undefined" && S.pret); await p.locator("#ax-bouton").waitFor({ timeout: 5000 }); await p.waitForTimeout(400); };
    const ouvrir8 = async (p) => { if (await p.getAttribute("#ax-bouton", "aria-expanded") !== "true") await p.click("#ax-bouton"); await p.waitForTimeout(900); };
    const bulles8 = (p, t) => p.evaluate((t) => [...document.querySelectorAll(".ax-msg.greg")].filter((e) => e.querySelector(".ax-bulle").textContent === t).map((e) => e.querySelector(".ax-echec")?.textContent ?? "").join(), t);
    conversationAlix.panne = true;
    await page8.fill("#ax-champ", "Jamais reçu essai");
    await page8.keyboard.press("Enter");
    await vrai8(bulleGreg("Jamais reçu essai").locator(".ax-echec").waitFor({ timeout: 8000 }));
    conversationAlix.panne = false;
    await rouvrir8();
    const sans1 = await bulles8(page8, "Jamais reçu essai");
    await page8.reload();
    await recharger8(page8);
    await ouvrir8(page8);
    const sans2 = await bulles8(page8, "Jamais reçu essai");
    rechercheAlix.fil.push({ id: "s9", de: "greg", texte: "Jamais reçu essai", quand: Math.floor(Date.now() / 1000) });
    await rouvrir8();
    const sans3 = await page8.evaluate(() => [...document.querySelectorAll(".ax-msg.greg .ax-bulle")].filter((b) => b.textContent === "Jamais reçu essai").length + "," + Object.keys(localStorage).filter((k) => k.includes("alix:s:") && localStorage.getItem(k).includes("Jamais reçu essai")).length);
    cas("sans_reponse_reste : « Pas de réponse » reste panneau rouvert et page rechargée, puis se fond dans l'historique qui le rend", sans1 === "Pas de réponse" && sans2 === "Pas de réponse" && sans3 === "1,0", `${sans1} ${sans2} ${sans3}`);

    // La session fermée pendant l'envoi : le message attend « Réessayer » au retour, le texte du champ aussi.
    const cookies = await ctx8.cookies();
    depuis = recus();
    await ctx8.clearCookies();
    // Le POST attend que la suite soit écrite : le 401 ferme la page juste après.
    let lacher401;
    const ecrit401 = new Promise((ok) => { lacher401 = ok; });
    await page8.route("**/api/gestion/alix/conversation", async (r) => { if (r.request().method() === "POST") await ecrit401; await r.continue(); });
    await page8.fill("#ax-champ", "Session fermée essai");
    await page8.keyboard.press("Enter");
    await page8.fill("#ax-champ", "Brouillon essai");
    lacher401();
    await page8.waitForURL(/connexion/, { timeout: 8000 });
    await page8.unroute("**/api/gestion/alix/conversation");
    await ctx8.addCookies(cookies);
    await page8.goto(ADRESSE + "/gestion/");
    await recharger8(page8);
    await ouvrir8(page8);
    const auRetour = [await bulles8(page8, "Session fermée essai"), recus() - depuis, await page8.inputValue("#ax-champ")];
    await page8.fill("#ax-champ", "");
    await bulleGreg("Session fermée essai").locator("button", { hasText: "Réessayer" }).click();
    await auCalme();
    cas("session_fermee_garde_le_message : « Pas envoyé » au retour, rien n'est parti seul, « Réessayer » l'envoie une fois",
      auRetour[0] === "Pas envoyé" && auRetour[1] === 0 && auRetour[2] === "Brouillon essai" && textesDepuis(depuis) === "Session fermée essai", `${auRetour} ${textesDepuis(depuis)}`);

    // Hors ligne, un second onglet le retrouve : il ne part que d'un seul.
    depuis = recus();
    await ctx8.setOffline(true);
    await page8.fill("#ax-champ", "Deux onglets essai");
    await page8.keyboard.press("Enter");
    await page8.evaluate(() => Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false }));
    await ctx8.setOffline(false);
    const onglet = await ctx8.newPage();
    await onglet.goto(ADRESSE + "/gestion/");
    await recharger8(onglet);
    await ouvrir8(onglet);
    const second = [await bulles8(onglet, "Deux onglets essai"), recus() - depuis];
    await page8.evaluate(() => { delete navigator.onLine; window.dispatchEvent(new Event("online")); });
    await auCalme();
    await onglet.waitForTimeout(300);
    cas("deux_onglets_un_envoi : l'autre onglet le montre sans l'envoyer, et le retire quand il part", second.join() === "Pas envoyé,0"
      && textesDepuis(depuis) === "Deux onglets essai" && await onglet.locator(".ax-msg.greg.ax-echoue").count() === 0, `${second} ${textesDepuis(depuis)}`);
    await onglet.close();

    // Écrire avant la fin de la première lecture : l'historique vient quand même.
    await page8.reload();
    await recharger8(page8);
    let lache8;
    const tenu = new Promise((ok) => { lache8 = ok; });
    await page8.route("**/api/gestion/alix/conversation", async (r) => { if (r.request().method() === "GET") await tenu; await r.continue(); });
    await page8.click("#ax-bouton");
    await page8.fill("#ax-champ", "Avant la lecture essai");
    await page8.keyboard.press("Enter");
    await page8.waitForTimeout(200);
    lache8();
    await page8.unroute("**/api/gestion/alix/conversation", { behavior: "wait" }).catch(() => {});
    await vrai8(page8.waitForFunction(() => !document.querySelector(".ax-fil-in[aria-busy], .ax-ecrit"), null, { timeout: 15000 }));
    const avantLecture = await visibles8();
    cas("ecrire_avant_la_lecture : l'historique, puis le message et sa réponse", avantLecture.includes("Des biens à Cologny ?")
      && avantLecture.indexOf("Avant la lecture essai") > avantLecture.indexOf("Des biens à Cologny ?") && avantLecture.at(-1) === conversationAlix.reponse, JSON.stringify(avantLecture));

    // La dictée refusée le dit, le texte écrit reste.
    await page8.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("non", "NotAllowedError")); });
    if (await page8.locator(".ax-dictee button").count()) {
      await page8.fill("#ax-champ", "Déjà écrit essai");
      await page8.click(".ax-dictee button");
      const dit = await vrai8(page8.locator(".ax-depot-err", { hasText: "Le micro est bloqué" }).waitFor({ timeout: 5000 }));
      cas("dictee_refusee : « Le micro est bloqué. », le texte écrit reste", dit && await page8.inputValue("#ax-champ") === "Déjà écrit essai");
      await page8.fill("#ax-champ", "");
    }

    // La page d'un client à 390 px : le bouton d'Alix ne couvre pas « Modifier ».
    const idHaut = await page8.evaluate(async () => { await API.enregistrerRecherche(null, { client: { nom: "Haut Essai" }, criteres: { communes: ["Nulle"] } }); return (await API.clients()).recherches.find((r) => r.client.nom === "Haut Essai").id; });
    await page8.setViewportSize({ width: 390, height: 844 });
    await page8.reload();
    await recharger8(page8);
    await page8.evaluate((id) => A["voir-recherche"](id), idHaut);
    await page8.locator(".cp-modifier-tel").waitFor({ timeout: 5000 });
    await capture8("client", 390);
    const place = await page8.evaluate(() => { const m = document.querySelector(".cp-modifier-tel").getBoundingClientRect(), b = document.getElementById("ax-bouton").getBoundingClientRect();
      return { ecart: b.left - m.right, milieux: Math.abs((m.top + m.bottom) / 2 - (b.top + b.bottom) / 2) }; });
    cas("modifier_client_libre : « Modifier » à gauche du bouton d'Alix, à la même hauteur", place.ecart >= 8 && place.milieux < 1.5, JSON.stringify(place));
    await page8.evaluate((id) => fetch("/api/gestion/clients/recherches/" + id, { method: "DELETE", credentials: "same-origin" }), idHaut);
    await page8.setViewportSize({ width: 1440, height: 900 });
    await page8.reload();
    await recharger8(page8);

    // La relecture de la PR 283. Deux « Oui » à la suite : le second échoue, l'historique ne rend que le premier.
    await ouvrir8(page8);
    await page8.fill("#ax-champ", "Oui essai");
    await page8.keyboard.press("Enter");
    await auCalme();
    const quandOui = Math.floor(Date.now() / 1000);
    conversationAlix.panne = true;
    await page8.fill("#ax-champ", "Oui essai");
    await page8.keyboard.press("Enter");
    await vrai8(bulleGreg("Oui essai").locator(".ax-echec").waitFor({ timeout: 8000 }));
    conversationAlix.panne = false;
    rechercheAlix.fil.push({ id: "s10", de: "greg", texte: "Oui essai", quand: quandOui }, { id: "s11", de: "alix", texte: "C’est noté essai.", quand: quandOui });
    await rouvrir8();
    const deuxOui = await bulles8(page8, "Oui essai");
    cas("deux_oui : le second, sans réponse, reste à côté du premier", deuxOui === ",Pas de réponse", deuxOui);

    // La première lecture en panne, puis une relecture qui rend le message : à sa place, sans marque.
    await page8.reload();
    await recharger8(page8);
    await page8.route("**/api/gestion/alix/conversation*", (r) => (r.request().method() === "GET" ? r.fulfill({ status: 502, contentType: "application/json", body: "{}" }) : r.continue()));
    await ouvrir8(page8);
    const enPanne8 = await bulles8(page8, "Oui essai");
    rechercheAlix.fil.push({ id: "s12", de: "greg", texte: "Oui essai", quand: quandOui + 1 }, { id: "s13", de: "alix", texte: "Bien reçu essai.", quand: quandOui + 2 });
    await page8.unroute("**/api/gestion/alix/conversation*");
    await page8.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await vrai8(page8.locator(".ax-bulle", { hasText: "Bien reçu essai." }).waitFor({ timeout: 40000 }));
    const finFil = (await visibles8()).slice(-4);
    cas("premiere_lecture_ratee : la relecture range la question avant sa réponse, sans « Pas de réponse »", enPanne8 === "Pas de réponse" && await bulles8(page8, "Oui essai") === ","
      && JSON.stringify(finFil) === JSON.stringify(["Oui essai", "C’est noté essai.", "Oui essai", "Bien reçu essai."]), `${enPanne8} ${JSON.stringify(finFil)}`);

    // En arrière-plan, le champ et le message en route sont gardés ; une autre page ouverte ne les prend pas, une page
    // ouverte après la fermeture de la première les reprend.
    const gardesDe = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(":alix:")).map((k) => JSON.parse(localStorage.getItem(k)).val.texte).sort().join());
    let lacheTour;
    const tourTenu = new Promise((ok) => { lacheTour = ok; });
    await page8.route("**/api/gestion/alix/conversation", async (r) => { if (r.request().method() === "POST") await tourTenu; await r.continue().catch(() => {}); });
    await page8.fill("#ax-champ", "En route essai");
    await page8.keyboard.press("Enter");
    await page8.fill("#ax-champ", "Champ gardé essai");
    await page8.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
    const cachee = await gardesDe(page8);
    const voisine = await ctx8.newPage();
    await voisine.goto(ADRESSE + "/gestion/");
    await recharger8(voisine);
    const chezVoisine = [await voisine.inputValue("#ax-champ"), await bulles8(voisine, "En route essai")];
    // Fermée sans pagehide, comme une page que l'iPhone décharge : ce qu'elle avait gardé en arrière-plan reste seul.
    const copie = await page8.evaluate(() => Object.entries(localStorage).filter(([k]) => k.includes(":alix:")));
    await voisine.evaluate((l) => { for (const [k, v] of l) { const b = JSON.parse(v); b.val.page = "page-fermee"; localStorage.setItem(k + "-morte", JSON.stringify(b)); } }, copie);
    await voisine.reload();
    await recharger8(voisine);
    const reprises = [await voisine.inputValue("#ax-champ"), await bulles8(voisine, "En route essai")];
    cas("arriere_plan : gardés, laissés à la page ouverte, repris quand elle est fermée", cachee === "Champ gardé essai,En route essai" && chezVoisine.join() === ","
      && reprises.join() === "Champ gardé essai,Pas de réponse", `${cachee} | ${chezVoisine} | ${reprises}`);
    await voisine.evaluate(() => { document.getElementById("ax-champ").value = ""; for (const k of Object.keys(localStorage)) if (k.endsWith("-morte")) localStorage.removeItem(k); });
    lacheTour();
    await page8.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); });
    await auCalme();
    await page8.unroute("**/api/gestion/alix/conversation");
    cas("…la réponse arrivée, rien ne reste gardé", await gardesDe(page8) === "", await gardesDe(page8));

    // Un onglet au champ vide n'efface pas le texte d'un autre ; après une déconnexion, il n'écrit plus rien.
    await page8.fill("#ax-champ", "Texte de l’autre onglet");
    await page8.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await voisine.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    const garde8 = await gardesDe(page8);
    await voisine.evaluate(() => BROUILLON.toutEffacer());
    await page8.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    const apresSortie = await gardesDe(page8);
    cas("deux_onglets_un_texte : le texte de l'un survit au champ vide de l'autre, et part à la déconnexion", garde8 === "Texte de l’autre onglet" && apresSortie === "", `${garde8} | ${apresSortie}`);
    await voisine.close();
    await page8.fill("#ax-champ", "");
    await page8.reload();
    await recharger8(page8);
    // Une pièce gardée revient sous sa bulle ; une valeur qui n'en est pas une, jamais.
    await page8.evaluate(() => BROUILLON.garderNote("alix:s:piece", { texte: "Avec pièce essai", quand: Date.now(), jointes: [null, { id: "x", genre: "lien", lien: "https://exemple.test", nom: "Lien" }, { id: "p-essai", nom: "plan.pdf", genre: "document", type: "application/pdf" }] }));
    await page8.reload();
    await recharger8(page8);
    const piece8 = await page8.evaluate(() => { const m = [...document.querySelectorAll(".ax-msg.greg")].find((e) => e.textContent.includes("Avec pièce essai")); return [m?.textContent.includes("plan.pdf"), m?.innerHTML.includes("exemple.test")].join(); });
    cas("piece_gardee : le document revient sous le message, un lien glissé là non", piece8 === "true,false", piece8);
    await page8.evaluate(() => BROUILLON.effacer("alix:s:piece"));
    await page8.reload();
    await recharger8(page8);
    const rouvert = await page8.evaluate(() => { BROUILLON.garderNote("alix:s:essai", { texte: "x" }); const l = !!BROUILLON.lireNote("alix:s:essai"); BROUILLON.effacer("alix:s:essai"); return l; });
    cas("…un compte de nouveau chargé garde ses messages", rouvert);

    // Se déconnecter n'en laisse rien dans le navigateur.
    const reste = await page8.evaluate(() => { BROUILLON.garderNote("alix:m:essai", { texte: "x" }); BROUILLON.toutEffacer(); BROUILLON.garderNote("alix:champ", { texte: "x" }); return Object.keys(localStorage).filter((k) => k.startsWith("fsp-brouillon:")).length; });
    cas("deconnexion_efface_les_messages : plus rien de gardé, même en quittant la page", reste === 0);
    await page8.reload();
    await recharger8(page8);

    const numeros = await page8.evaluate(() => ["079 000 11 11", "+41 (0)79 000 11 11", "0041790001111", "+41790001111 / +41790002222", "+41790001111 +41790002222", ""].map(telephoneLu));
    cas("numero_partenaire_national : sans indicatif ou à plusieurs, tel qu'il est écrit", JSON.stringify(numeros) === JSON.stringify(["079 000 11 11", "+41 79 000 11 11", "+41 79 000 11 11",
      "+41790001111 / +41790002222", "+41790001111 +41790002222", ""]), JSON.stringify(numeros));
    cas("lot 6 : sans erreur dans la console", !erreurs8.length || (console.log(erreurs8.join("\n")), false));

    // Tâche 3 : la fiche d'un partenaire, numéro rangé en chiffres : lisible pour un compte de la liste, tel quel sinon.
    const cree = await page8.evaluate(() => fetch("/api/gestion/partenaires", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: JSON.stringify({ prenom: "Numéro", nom: "Essai Partenaire", telephone: "+41790001111" }) }).then((r) => r.json()));
    idPart = cree?.partenaire?.id ?? cree?.id ?? null;
    const faitsPartenaire = async () => {
      await page8.reload();
      await page8.waitForFunction(() => typeof S !== "undefined" && S.pret);
      await page8.evaluate((id) => { A.aller("partenaires"); A["pt-ouvrir"](id); }, idPart);
      await page8.locator(".contact-faits").waitFor({ timeout: 8000 });
      return sansNbsp(await page8.textContent(".contact-faits"));
    };
    const julien = await faitsPartenaire();
    cas("partenaire_numero_julien : compte de la liste : « +41 79 000 11 11 »", julien.includes("+41 79 000 11 11"), julien);
    await capture8("partenaire", 1440);

    // Tâche 4 : la civilité d'un client, pour un compte de la liste.
    const civ = page8.locator('#voile [data-k="civ"]');
    const presses = () => civ.evaluateAll((l) => l.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent).join());
    const civiliteDe = () => page8.evaluate(() => fetch("/api/gestion/clients").then((r) => r.json()).then((j) => j.recherches.find((r) => r.client.nom === "Civilité Essai")?.client.civilite ?? null));
    await page8.evaluate(() => { A.aller("recherches"); A["recherche-form"](); });
    cas("civilite_champ_julien : « Civilité », Madame et Monsieur, rien de choisi", JSON.stringify(await civ.allTextContents()) === JSON.stringify(["Madame", "Monsieur"])
      && await page8.locator("#voile .lab", { hasText: /^Civilité$/ }).count() === 1 && await presses() === "");
    await capture8("contact", 1440);
    await page8.setViewportSize({ width: 390, height: 844 });
    await page8.waitForTimeout(200);
    await capture8("contact", 390);
    await page8.setViewportSize({ width: 1440, height: 900 });
    await page8.fill("#r-nom", "Civilité Essai");
    await civ.first().click();
    await page8.click('[data-a="recherche-ok"]');
    await page8.locator("#voile").waitFor({ state: "hidden" });
    idClient = await page8.evaluate(() => RECHERCHES.find((r) => r.nom === "Civilité Essai")?.id ?? null);
    const posee = await civiliteDe();
    await page8.evaluate((id) => A["recherche-form"](id), idClient);
    const relue = await presses();
    await civ.first().click();
    const retiree = await presses();
    await civ.first().click();
    await page8.click('[data-a="recherche-ok"]');
    await page8.locator("#voile").waitFor({ state: "hidden" });
    cas("…« Madame » s'enregistre et se relit ; un second appui la retire", posee === "madame" && relue === "Madame" && retiree === "" && await civiliteDe() === "madame", [posee, relue, retiree].join());
    await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: [] }));
    const greg = await faitsPartenaire();
    cas("partenaire_numero_greg : compte hors liste : le numéro tel qu'il est rangé, ni loupe ni bouton", greg.includes("+41790001111") && !greg.includes("+41 79 000 11 11")
      && await page8.locator("#ax-bouton, #ax-loupe").count() === 0, greg);
    await page8.evaluate((id) => { A.aller("recherches"); A["recherche-form"](id); }, idClient);
    const sansCiv = await civ.count() === 0 && await page8.locator("#voile", { hasText: "Civilité" }).locator(".lab", { hasText: "Civilité" }).count() === 0;
    await page8.fill("#r-tel", "+41 79 000 11 11");
    await page8.click('[data-a="recherche-ok"]');
    await page8.locator("#voile").waitFor({ state: "hidden" });
    cas("civilite_absente_greg : compte hors liste : pas de « Civilité », et son enregistrement la garde", sansCiv && await civiliteDe() === "madame");
  } finally {
    R2.objets.delete(LISTE_PANNEAU);
    Object.assign(rechercheAlix, { actif: false, fil: [] });
    conversationAlix.panne = false;
    await ctx8.setOffline(false).catch(() => {});
    if (idClient) await page8.evaluate((id) => fetch("/api/gestion/clients/recherches/" + id, { method: "DELETE", credentials: "same-origin" }), idClient).catch(() => {});
    if (idPart) await page8.evaluate((id) => fetch("/api/gestion/partenaires/" + id, { method: "DELETE", credentials: "same-origin" }), idPart).catch(() => {});
    await ctx8.close();
  }

  // Alix en panneau, avant l'ouverture à un client (23.12.2026) : l'envoi préparé se lit en entier (nom, numéro, message) ;
  // le champ grandit ; le curseur ne quitte jamais ce que la personne tient, et un geste ne part qu'une fois ; la dictée
  // au clavier ; au doigt, le focus ne tombe pas sur la page. À 1440×900 à la souris, à 390×844 au doigt. Données d'essai.
  console.log("Alix en panneau : l'envoi préparé, le champ, le focus");
  for (const [taille, options] of [["1440×900", { viewport: { width: 1440, height: 900 } }], ["390×844", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
    const doigt = !!options.hasTouch, largeur = options.viewport.width;
    await R2.put(LISTE_PANNEAU, JSON.stringify({ comptes: ["gregory-lyonnet"] }));
    Object.assign(env, { GESTION_ALIX_CLE: gestesAlix.cle, GESTION_ALIX_COMPTES: EMAIL });
    // Un rappel fait reste fermé pour le compte (alix_traites) : ses identifiants changent avec la taille.
    const rappel = (id, texte) => ({ id, texte, quand: Math.floor(Date.now() / 1000) - 300, etat: "envoye" });
    const LONG = "rappeler le notaire essai pour l’acte de vente, la date de signature et les clés de la cave et du garage";
    Object.assign(traceAlix, { actif: true, fil: [], n: 0, journal: [], rappels: [rappel("f1x" + largeur, LONG), rappel("f2x" + largeur, "second rappel essai"), rappel("f3x" + largeur, "troisième rappel essai")] });
    Object.assign(gestesAlix, { actif: false, bien: BIEN_ESSAI.slug, montant: 0, fil: [], n: 0 });
    const donneesAvant9 = JSON.stringify(donnees(), null, 2) + "\n";
    const ctx9 = await navigateur.newContext(options);
    await ctx9.addInitScript(nvVueDAvance);
    // Un micro muet et un faux service de transcription : la dictée s'écoute sans appareil ni réseau.
    await ctx9.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
      window.WebSocket = class {
        constructor() { this.readyState = 0; setTimeout(() => { this.readyState = 1; this.dire({ message_type: "session_started", session_id: "s" }); this.dire({ message_type: "partial_transcript", text: "dicté essai" }); }, 40); }
        dire(m) { this.onmessage?.({ data: JSON.stringify(m) }); }
        send(t) { if (JSON.parse(t).commit) setTimeout(() => this.dire({ message_type: "committed_transcript", text: "dicté essai" }), 20); }
        close() { this.readyState = 3; setTimeout(() => this.onclose?.({}), 0); }
      };
    });
    const page9 = await ctx9.newPage();
    const erreurs9 = [];
    page9.on("pageerror", (e) => erreurs9.push(e.message));
    const gestes9 = [];
    page9.on("request", (r) => { if (r.method() === "POST" && /\/a-traiter\//.test(r.url())) gestes9.push(r.postData()); });
    const vrai9 = (p) => p.then(() => true, () => false);
    // Ce que tient la personne : l'identifiant ou les classes, puis le nom lu.
    const tenu = () => page9.evaluate(() => { const a = document.activeElement; return a === document.body ? "BODY" : (a.id || a.className || a.tagName) + "|" + (a.getAttribute("aria-label") || ""); });
    const presser = (l) => (doigt ? l.tap() : l.click());
    // Safari montre l'anneau de ce qu'un script focalise après un toucher (mesuré dans WebKit) ; ici, on le demande.
    const anneauDe = (sel, porteur = sel) => page9.evaluate(([s, p]) => {
      const e = document.querySelector(s);
      document.activeElement.blur();
      if (e.tabIndex < 0) e.tabIndex = -1;
      e.focus({ preventScroll: true, focusVisible: true });
      return e.matches(":focus-visible") ? getComputedStyle(document.querySelector(p)).outlineStyle : "sans focus visible";
    }, [sel, porteur]);
    const capture9 = async (nom) => {
      if (!process.env.CAPTURES) return;
      for (const mode of ["clair", "sombre"]) {
        await page9.evaluate((m) => { document.documentElement.dataset.mode = m; }, mode);
        await page9.waitForTimeout(350);
        await page9.screenshot({ path: path.join(process.env.CAPTURES, `alix-focus-${nom}-${largeur}-${mode}.png`) });
      }
      await page9.evaluate(() => { document.documentElement.dataset.mode = "clair"; });
    };
    const bouton9 = page9.locator("#ax-bouton");
    const charger = async () => {
      await page9.goto(ADRESSE + "/gestion/");
      await page9.waitForFunction(() => typeof S !== "undefined" && S.pret);
      await bouton9.waitFor({ timeout: 5000 });
      await bouton9.click();
      await page9.locator(".ax-fil-in .ax-msg").first().waitFor({ timeout: 8000 });
      await page9.waitForTimeout(450);
    };
    const reponses = () => page9.locator(".ax-msg.alix .ax-bulle").count();
    const finie = (n) => vrai9(page9.waitForFunction((x) => document.querySelectorAll(".ax-msg.alix .ax-bulle").length > x && !document.querySelector(".ax-fil-in[aria-busy], .ax-ecrit"), n, { timeout: 15000 }));
    try {
      await page9.goto(ADRESSE + "/gestion/connexion");
      await page9.fill('input[name="email"]', EMAIL);
      await page9.fill('input[name="pass"]', MDP);
      await Promise.all([page9.waitForURL(/\/gestion\/$/), page9.locator('#formulaire [type="submit"]').click()]);
      await page9.waitForFunction(() => typeof S !== "undefined" && S.pret);
      await page9.evaluate(async () => { const c = await API.clients(); for (const r of c.recherches || []) await API.enregistrerRecherche(r.id, { suivi: { ...(r.suivi || {}), statut: "suspendue" } }); });

      // 1. L'envoi préparé.
      const NOM = "Marie-Christine Essai de la Tour-Hoffmann et Jean-Baptiste Essai de la Tour";
      const TEXTE = "Bonjour Madame,\n\nLe bien <b>d’essai</b> est toujours disponible.\n" + Array.from({ length: 14 }, (_, i) => `Ligne ${i + 1} du message d’essai.`).join("\n") + "\nBonne journée";
      const preparer = (autres) => { piecesAlix.envoi = { nom: NOM, numero: "+41790000061", sujet: "fiche", document: "fiche-essai.pdf", titre: "Villa d’essai", mot_de_passe: false, slug: null, quand: Date.now() / 1000, texte: TEXTE, ...autres }; };
      const envoi = page9.locator(".ax-tache", { has: page9.locator('[data-ax-geste="envoyer"]') });
      preparer();
      await charger();
      await envoi.waitFor({ timeout: 8000 });
      const nomLu = await envoi.locator(".ax-tache-nom").evaluate((e) => [e.textContent, e.scrollWidth <= e.clientWidth, e.getBoundingClientRect().height > 30]);
      cas(`${taille} : envoi_nom_entier : un nom long se lit en entier, sur plusieurs lignes, le numéro dessous`, nomLu[0] === `Envoyer à ${NOM}\u00a0?` && nomLu[1] && nomLu[2]
        && await envoi.locator(".ax-tache-num").textContent().catch(() => "") === "+41 79 000 00 61");
      const zone = envoi.locator(".ax-tache-texte");
      const zoneLue = await zone.count() ? await zone.evaluate((e) => [e.textContent, getComputedStyle(e).whiteSpace, e.scrollHeight > e.clientHeight + 20, e.querySelector("b") === null]) : [];
      cas(`${taille} : envoi_texte : le message exact, ses retours à la ligne, sans balise, dans une zone qui défile`, zoneLue[0] === TEXTE && zoneLue[1] === "pre-wrap" && zoneLue[2] && zoneLue[3], JSON.stringify(zoneLue));
      if (await zone.count()) await zone.focus();
      await page9.keyboard.press("PageDown");
      await page9.waitForTimeout(400);
      cas(`${taille} : envoi_texte_clavier : la zone prend le focus et défile au clavier`, await zone.count() === 1 && await zone.evaluate((e) => e.scrollTop > 0 && document.activeElement === e));
      // Trop long, sa suite se voit : le bas du message se fond dans le panneau, même coupé sur une ligne vide ; au bout, le voile
      // part. Il suit l'arrondi de la bulle, sans mordre l'anneau du focus.
      const voile = () => envoi.evaluate((e) => { const v = getComputedStyle(e.querySelector(".ax-tache-gestes"), "::before"), coin = (s) => s.borderBottomLeftRadius + s.borderBottomRightRadius;
        return v.content !== "none" && /gradient/.test(v.backgroundImage) && (coin(v) === coin(getComputedStyle(e.querySelector(".ax-tache-texte"))) || "coins carrés"); });
      const defiler = (part) => zone.evaluate((e, x) => new Promise((ok) => { e.scrollTop = x * e.scrollHeight; requestAnimationFrame(() => requestAnimationFrame(ok)); }), part);
      const suite = [];
      for (const part of [0, 1, 0]) { await defiler(part); suite.push(await voile()); }
      cas(`${taille} : envoi_suite : trop long, le bas du message se fond ; au bout, il se lit sans voile`, suite.join() === "true,false,true", suite.join());
      // Ce qui manque du message (px), sa hauteur, « Envoyer » entier dans la liste, le champ d'écriture entier dans le panneau.
      const vuEnvoi = () => envoi.evaluate((e) => {
        const boite = (s) => document.querySelector(s).getBoundingClientRect(), z = e.querySelector(".ax-tache-texte"), b = e.querySelector('[data-ax-geste="envoyer"]').getBoundingClientRect();
        return [z.scrollHeight - z.clientHeight, z.clientHeight, b.top >= boite(".ax-taches-l").top && b.bottom <= boite(".ax-taches-l").bottom, boite("#ax-champ").bottom <= boite(".ax-panneau").bottom];
      });
      const enVue = async (l, h) => { await page9.setViewportSize({ width: l, height: h }); await page9.waitForTimeout(300); return vuEnvoi(); };
      // Le petit iPhone dans Safari, barres comprises ; un ordinateur portable.
      const petit = doigt ? [375, 553] : [1280, 600];
      const serre = await enVue(...petit);
      cas(`${taille} : envoi_petit_ecran : à ${petit.join("×")}, nom et message longs, « Envoyer », le champ d'écriture et trois lignes du message restent en vue`, serre[1] >= 60 && serre[2] && serre[3], serre.join());
      await capture9("envoi-petit");
      await page9.setViewportSize(options.viewport);
      await capture9("envoi");
      // Un message comme Alix en compose : entier, sans rien à faire défiler.
      const USUEL = "Bonjour Madame,\n\nLa villa d’essai est toujours disponible, et le propriétaire peut nous recevoir samedi à 10 h ou lundi en fin de journée. La vue sur le lac se prend depuis le salon et les trois chambres du haut.\n\nVoulez-vous que je vous réserve l’un de ces deux moments ?\n\nBonne journée";
      preparer({ texte: USUEL });
      await charger();
      await envoi.waitFor({ timeout: 8000 });
      const entier = await vuEnvoi();
      const sansVoile = !await voile();
      // Un pixel au plus, l'arrondi des hauteurs : la gestion ne fond le message qu'au-delà (suiteDessous, app/alix.js).
      cas(`${taille} : envoi_message_entier : un message de quelques phrases se lit en entier, sans voile, « Envoyer » en vue`, entier[0] <= 1 && entier[2] && entier[3] && sansVoile, `${entier} ${sansVoile}`);
      // Les rappels d'après ne prennent rien au fil : la liste s'ouvre à la hauteur de l'envoi (4 px de marge en haut et en bas).
      const [enTrop, depasse] = await envoi.evaluate((e) => { const l = e.closest(".ax-taches-l").getBoundingClientRect(), b = e.getBoundingClientRect();
        return [Math.round(l.height - b.height), Math.round(l.bottom - e.nextElementSibling.getBoundingClientRect().top)]; });
      cas(`${taille} : envoi_fil : la liste s'ouvre à la hauteur de l'envoi, sans un bout de la ligne d'après, le fil garde le reste`, enTrop >= 7 && enTrop <= 9 && depasse <= 0, `${enTrop} ${depasse}`);
      await capture9("envoi-usuel");
      const coupe = await enVue(...petit);
      cas(`${taille} : envoi_suite_petit : le même message, coupé sur un petit écran, se fond`, coupe[0] > 12 && await voile() === true, `${coupe}`);
      await capture9("envoi-usuel-petit");
      // Un champ long serre la liste ; vidé, il lui rend sa place, même si elle s'est redessinée entre-temps.
      const hauteurListe = () => page9.locator(".ax-taches-l").evaluate((l) => Math.round(l.getBoundingClientRect().height));
      const hauteurs = [await hauteurListe()];
      await page9.locator("#ax-champ").fill(Array.from({ length: 8 }, (_, i) => `ligne ${i}`).join("\n"));
      for (let i = 0; i < 2; i += 1) await page9.locator(".ax-taches-t").click();
      hauteurs.push(await hauteurListe());
      await page9.locator("#ax-champ").fill("");
      hauteurs.push(await hauteurListe());
      cas(`${taille} : envoi_champ_long : serrée par un champ long, la liste reprend sa hauteur quand il se vide`, hauteurs[1] < hauteurs[0] && hauteurs[2] === hauteurs[0], hauteurs.join());
      await page9.locator(".ax-loupe").click();
      await page9.evaluate(() => window.dispatchEvent(new Event("resize")));
      await page9.locator(".ax-loupe").click();
      hauteurs.push(await hauteurListe());
      cas(`${taille} : envoi_recherche : masquée le temps d'une recherche, la liste reprend sa hauteur`, hauteurs[3] === hauteurs[0], hauteurs.join());
      await page9.setViewportSize(options.viewport);
      preparer({ nom: null, texte: null, document: null, titre: null });
      await charger();
      await envoi.waitFor({ timeout: 8000 });
      cas(`${taille} : envoi_sans_nom : le numéro tient lieu de nom et ne se répète pas ; sans texte, pas de zone`, (await envoi.locator(".ax-tache-nom").textContent()) === "Envoyer à +41 79 000 00 61\u00a0?"
        && await envoi.locator(".ax-tache-num, .ax-tache-texte").count() === 0);
      preparer({ nom: "un visiteur du site", numero: null, document: null, titre: null, texte: "Oui, il est libre." });
      await charger();
      await envoi.waitFor({ timeout: 8000 });
      cas(`${taille} : envoi_sans_numero : un visiteur sans numéro : son nom et le message`, (await envoi.locator(".ax-tache-nom").textContent()) === "Envoyer à un visiteur du site\u00a0?"
        && await envoi.locator(".ax-tache-num").count() === 0 && await zone.textContent().catch(() => "") === "Oui, il est libre.");
      const reference = [];
      for (const texte of ["Le courtier vous transmet quelques lignes sur la référence 123 :\nVilla d’essai, 5 pièces", "Voici le bien."]) {
        preparer({ nom: "Partenaire Essai", document: null, titre: "Référence 123", texte });
        await charger();
        await envoi.waitFor({ timeout: 8000 });
        reference.push((await envoi.innerText()).toLowerCase().split("référence 123").length - 1);
        if (!reference[1]) await capture9("envoi-partenaire");
      }
      cas(`${taille} : envoi_partenaire : « Référence 123 » se lit une fois, dans le message ou sous le nom`, reference.join() === "1,1", reference.join());
      piecesAlix.envoi = null;

      // 2. Le champ grandit avec le texte.
      await charger();
      const champ = page9.locator("#ax-champ");
      const hauteur = () => champ.evaluate((e) => Math.round(e.getBoundingClientRect().height));
      const uneLigne = await hauteur();
      await champ.focus();
      await page9.keyboard.type("Un");
      const memeLigne = await hauteur();
      if (doigt) await champ.evaluate((e) => { e.setRangeText("\ndeux\ntrois", 2, 2, "end"); e.dispatchEvent(new Event("input", { bubbles: true })); });
      else { await page9.keyboard.press("Shift+Enter"); await page9.keyboard.type("deux"); await page9.keyboard.press("Shift+Enter"); await page9.keyboard.type("trois"); }
      const troisLignes = await hauteur();
      cas(`${taille} : champ_grandit : Maj+Entrée va à la ligne, le champ grandit avec le texte`, await champ.inputValue() === "Un\ndeux\ntrois" && memeLigne === uneLigne && troisLignes >= uneLigne + 36, `${uneLigne} ${troisLignes}`);
      await capture9("champ-trois-lignes");
      // Quitter la page garde le brouillon et ses lignes.
      await page9.evaluate(() => window.dispatchEvent(new Event("pagehide")));
      await charger();
      cas(`${taille} : champ_brouillon : rechargé, le brouillon revient avec ses lignes et sa hauteur`, await champ.inputValue() === "Un\ndeux\ntrois" && await hauteur() === troisLignes);
      const partis = conversationAlix.recus.length;
      // La validation d'une composition (accents, autres écritures) n'envoie rien ; Safari la donne sans isComposing, touche 229.
      await champ.evaluate((e) => { for (const o of [{ isComposing: true }, { keyCode: 229 }]) e.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...o })); });
      await page9.waitForTimeout(200);
      cas(`${taille} : champ_composition : Entrée qui valide une composition n'envoie rien`, conversationAlix.recus.length === partis && await champ.inputValue() === "Un\ndeux\ntrois");
      const avantEnvoi = await reponses();
      await champ.focus();
      // Au doigt, un clavier Android qui ne nomme pas Entrée demande un saut de ligne, le mot encore souligné : il envoie.
      if (doigt) await champ.evaluate((e) => e.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertLineBreak", isComposing: true, bubbles: true, cancelable: true })));
      else await page9.keyboard.press("Enter");
      cas(`${taille} : champ_envoi : Entrée envoie avec les lignes, le champ revient à une ligne`, await champ.inputValue() === "" && await hauteur() === uneLigne
        && await finie(avantEnvoi) && conversationAlix.recus.at(-1).texte === "Un\ndeux\ntrois");
      await champ.fill(Array.from({ length: 12 }, (_, i) => "ligne " + i).join("\n"));
      const plafond = await champ.evaluate((e) => [e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight), e.scrollHeight > e.clientHeight, parseFloat(getComputedStyle(e).fontSize)]);
      cas(`${taille} : champ_plafond : cinq lignes environ, puis il défile${doigt ? " ; 16 px" : ""}`, plafond[0] > 5 && plafond[0] < 6.2 && plafond[1] && (!doigt || plafond[2] >= 16), plafond.join());
      // Écrit à la fin, la fin est en vue et la première ligne visible n'est pas coupée ; relu plus haut, le texte y reste
      // quand une réponse arrive ou que la fenêtre change.
      await page9.keyboard.type("x");
      await page9.waitForTimeout(100);
      const lignesVues = await champ.evaluate((e) => { const s = getComputedStyle(e), h = parseFloat(s.lineHeight); return [Math.round((e.scrollTop - parseFloat(s.paddingTop)) % h), Math.round(e.scrollHeight - e.clientHeight - e.scrollTop)]; });
      cas(`${taille} : champ_lignes_entieres : écrit à la fin, la fin en vue, la première ligne visible entière`, lignesVues.join() === "0,0", lignesVues.join());
      await capture9("champ-plafond");
      const enHaut = await champ.evaluate((e) => { e.scrollTop = 0; window.dispatchEvent(new Event("resize")); return e.scrollTop; });
      cas(`${taille} : champ_relu : relu plus haut, le texte ne revient pas à la fin de lui-même`, enHaut === 0, String(enHaut));
      await champ.fill("");
      cas(`${taille} : champ_vide : vidé, il revient à une ligne`, await hauteur() === uneLigne);

      // Un rappel long se lit en entier.
      const rappelLong = page9.locator(".ax-tache-nom", { hasText: "clés de la cave" });
      cas(`${taille} : rappel_entier : un rappel long se lit en entier`, await rappelLong.evaluate((e) => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().height > 30));
      await capture9("rappels");

      // 3. « Fait », puis la frappe, avec un serveur lent : un seul geste, et le curseur reste dans le champ.
      let lent = 900, refus = false;
      await page9.route("**/api/gestion/alix/a-traiter/**", async (r) => { await page9.waitForTimeout(lent); return refus ? r.fulfill({ status: 409, json: { erreur: "Pas fait. Réessayez." } }) : r.fallback(); });
      const faits = page9.locator(".ax-tache-ok");
      const reste = (n) => vrai9(page9.waitForFunction((x) => document.querySelectorAll(".ax-tache-ok").length === x, n, { timeout: 6000 }));
      const arrivee = () => page9.waitForResponse((r) => /\/a-traiter\//.test(r.url())).then(() => page9.waitForTimeout(150));
      refus = true;
      let venue = arrivee();
      await faits.first().focus();
      await page9.keyboard.press("Enter");
      await page9.waitForTimeout(100);
      const pendant = await tenu();
      await champ.focus();
      await page9.keyboard.type("Bon");
      await venue;
      await page9.keyboard.type("jour à tous");
      cas(`${taille} : geste_refuse_puis_frappe : un refus ne prend pas le curseur du champ`, await champ.inputValue() === "Bonjour à tous" && (await tenu()).startsWith("ax-champ") && gestes9.length === 1, await tenu());
      cas(`${taille} : geste_en_cours : le focus ne tombe pas pendant l'envoi`, pendant !== "BODY", pendant);
      refus = false; gestes9.length = 0;
      await champ.fill("");
      venue = arrivee();
      await faits.first().focus();
      await page9.keyboard.press("Enter");
      await champ.focus();
      await page9.keyboard.type("Bon");
      await venue;
      await page9.keyboard.type("jour à tous");
      await page9.waitForTimeout(300);
      cas(`${taille} : fait_puis_frappe : un seul rappel terminé, le texte entier dans le champ`, await reste(2) && gestes9.length === 1 && await champ.inputValue() === "Bonjour à tous" && (await tenu()).startsWith("ax-champ"), `${gestes9.length} ${await tenu()}`);
      await champ.fill("");
      // Entrée tenue enfoncée, puis pressée de nouveau : le rappel suivant n'est pas terminé.
      lent = 150; gestes9.length = 0;
      await faits.first().focus();
      venue = arrivee();
      await page9.keyboard.down("Enter");
      for (let i = 0; i < 12; i++) { await page9.keyboard.down("Enter"); await page9.waitForTimeout(50); }
      await page9.keyboard.up("Enter");
      await venue;
      const suivante = await tenu();
      await page9.keyboard.press("Enter");
      await page9.waitForTimeout(400);
      cas(`${taille} : fait_tenu : Entrée tenue ne termine qu'un rappel ; le focus va à la ligne suivante, pas à son « Fait »`, await reste(1) && gestes9.length === 1 && /^ax-tache-l\|/.test(suivante), `${gestes9.length} ${suivante}`);
      // Un double clic, ou un double toucher, sur « Fait » avec un serveur rapide : la ligne d'après vient sous le doigt.
      lent = 0;
      traceAlix.rappels = [rappel("g1x" + largeur, "premier double essai"), rappel("g2x" + largeur, "second double essai")];
      await charger();
      await reste(2);
      gestes9.length = 0;
      const place = await faits.first().boundingBox(), cx = place.x + place.width / 2, cy = place.y + place.height / 2;
      if (doigt) { await page9.touchscreen.tap(cx, cy); await reste(1); await page9.touchscreen.tap(cx, cy); }
      else { await page9.mouse.click(cx, cy); await reste(1); await page9.mouse.click(cx, cy, { clickCount: 2 }); }
      await page9.waitForTimeout(500);
      cas(`${taille} : fait_double : un double ${doigt ? "toucher" : "clic"} ne termine qu'un rappel`, gestes9.length === 1 && await faits.count() === 1, `${gestes9.length} ${await faits.count()}`);
      lent = 150;
      // 5. La dernière ligne traitée.
      await presser(faits.first());
      await vrai9(page9.waitForFunction(() => document.querySelector(".ax-taches").hidden, null, { timeout: 6000 }));
      await page9.waitForTimeout(200);
      const dernier = await tenu();
      cas(`${taille} : derniere_ligne : le bandeau parti, le focus va ${doigt ? "au fil, sans le clavier" : "au champ"}`, doigt ? dernier.endsWith("|Conversation avec Alix") : dernier.startsWith("ax-champ"), dernier);
      if (doigt) {
        const touches = [await anneauDe(".ax-fil-in", ".ax-fil")];
        const fondu = await page9.evaluate(() => getComputedStyle(document.querySelector(".ax-fil")).maskImage);
        touches.push(await anneauDe("#ax-plus"));
        await page9.keyboard.press("Shift");
        const clavier = await page9.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
        cas(`${taille} : anneau_au_doigt : aucun cadre bleu après un toucher, et le fil garde son fondu ; le cadre revient à la première touche d'un clavier`, touches.join() === "none,none" && /gradient/.test(fondu) && clavier === "solid", `${touches} ${fondu} ${clavier}`);
      }
      await page9.unroute("**/api/gestion/alix/a-traiter/**");

      // 4. La dictée au clavier.
      await page9.route((u) => u.pathname.endsWith("/api/gestion/dictee"), async (r) => { await page9.waitForTimeout(300); return r.fulfill({ json: { jeton: "jeton-essai", adresse: "wss://dictee.essai.test/", mots: [], duree: 300 } }); });
      // Le panneau pose le texte tel que dicté : la remise au propre de Notes n'est pas appelée (24.12.2026).
      let propres9 = 0;
      await page9.route((u) => u.pathname.endsWith("/api/gestion/dictee/propre"), (r) => { propres9++; return r.fulfill({ json: { texte: "Dicté essai." } }); });
      const micro = page9.locator(".ax-dictee button");
      await page9.evaluate(() => { window.__dit = []; new MutationObserver(() => { const t = document.querySelector(".ax-cache[role=status]").textContent; if (t) window.__dit.push(t); }).observe(document.querySelector(".ax-cache[role=status]"), { childList: true, characterData: true, subtree: true }); });
      await champ.fill("Mon texte");
      await micro.focus();
      await page9.keyboard.press("Enter");
      await page9.waitForTimeout(100);
      const ouverture = await tenu();
      const ecoute = await vrai9(page9.locator(".ax-ecoute").waitFor({ timeout: 6000 }));
      await page9.waitForTimeout(700);
      cas(`${taille} : dictee_clavier : le focus reste sur le bouton jusqu'à « Arrêter la dictée », dite une fois`, ecoute && !ouverture.startsWith("BODY") && (await tenu()).endsWith("|Arrêter la dictée")
        && JSON.stringify(await page9.evaluate(() => window.__dit)) === JSON.stringify(["Arrêter la dictée"]), `${ouverture} ${await tenu()} ${await page9.evaluate(() => window.__dit)}`);
      if (doigt) cas(`${taille} : dictee_cible : « Arrêter la dictée » fait au moins 44 px`, await micro.evaluate((e) => { const r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }));
      await capture9("dictee");
      await page9.keyboard.press("Enter");
      const dicte = await vrai9(page9.waitForFunction(() => { const c = document.getElementById("ax-champ"); return c.value === "Mon texte dicté essai" && !c.readOnly; }, null, { timeout: 8000 }));
      cas(`${taille} : dictee_finie : le texte dicté suit le brouillon ; le focus ${doigt ? "reste sur le micro, sans ouvrir le clavier" : "va au champ"}`, dicte && propres9 === 0 && (doigt ? (await tenu()).endsWith("|Dicter") : (await tenu()).startsWith("ax-champ")), `${await champ.inputValue()} ${await tenu()}`);
      await champ.fill("");

      // Un prix annulé, puis une carte ouverte.
      gestesAlix.actif = true;
      const ecrire9 = async (t) => { const n = await reponses(); await champ.fill(t); await champ.press("Enter"); await finie(n); };
      await ecrire9("Baisse le prix de l’essai à 2’400’000");
      await ecrire9("oui");
      const annuler = page9.locator(".ax-annuler").last();
      await annuler.waitFor({ timeout: 8000 });
      if (doigt) cas(`${taille} : annuler_cible : « Annuler » un prix fait au moins 44 px`, await annuler.evaluate((e) => { const r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }));
      await capture9("prix");
      await presser(annuler);
      await page9.locator(".ax-annule").first().waitFor({ timeout: 8000 });
      await page9.waitForTimeout(300);
      const apresPrix = await tenu();
      cas(`${taille} : prix_annule : le focus va ${doigt ? "à la carte du bien, sans le clavier" : "au champ"}`, doigt ? apresPrix.startsWith("ax-carte|") : apresPrix.startsWith("ax-champ"), apresPrix);
      await presser(page9.locator(".ax-msg.alix .ax-carte").last());
      await page9.waitForFunction(() => S.vue === "fiche", null, { timeout: 5000 });
      await page9.waitForTimeout(700);
      const ouverte = await page9.evaluate(() => { const a = document.activeElement; return a === document.body ? "BODY" : a.matches("#vue h1") ? "titre" : a.className; });
      cas(`${taille} : carte_ouverte : le focus ${doigt ? "va au titre de la fiche" : "reste sur la carte"}`, doigt ? ouverte === "titre" : ouverte.includes("ax-carte"), ouverte);
      if (doigt) { const titre = await anneauDe("#vue h1"); cas(`${taille} : anneau_du_titre : aucun cadre bleu autour du titre ouvert au doigt`, titre === "none", titre); }

      // Le fil relu à la réouverture : la carte que la personne a déjà prise garde le focus.
      if (await bouton9.getAttribute("aria-expanded") === "true") { await bouton9.click(); await page9.waitForTimeout(350); }
      // La lecture attend que la carte soit prise : l'essai ne dépend pas de la vitesse de la machine.
      let rendreLeFil;
      const cartePrise = new Promise((ok) => { rendreLeFil = ok; });
      await page9.route("**/api/gestion/alix/conversation", async (r) => { if (r.request().method() === "GET") await cartePrise; return r.fallback(); });
      await bouton9.click();
      await page9.waitForTimeout(450);
      const carteFil = page9.locator(".ax-msg.alix .ax-carte").last();
      await carteFil.focus();
      await carteFil.evaluate((e) => { e.dataset.avant = "1"; });
      rendreLeFil();
      const relu = await vrai9(page9.waitForFunction(() => !document.querySelector(".ax-carte[data-avant]"), null, { timeout: 5000 }));
      cas(`${taille} : fil_relu : la carte tenue garde le focus quand le fil se relit`, relu && (await tenu()).startsWith("ax-carte|"), `${relu} ${await tenu()}`);
      await page9.unroute("**/api/gestion/alix/conversation");
      gestesAlix.actif = false;

      // Le fil au clavier : assez long pour défiler, il prend le focus et son anneau se voit, sans fondu qui le coupe.
      traceAlix.fil = Array.from({ length: 24 }, (_, i) => ({ id: "long" + i, de: "alix", texte: `Message d’essai ${i + 1}.`, quand: Math.floor(Date.now() / 1000) - 600 + i }));
      await charger();
      await champ.focus();
      let anneau = null;
      for (let i = 0; i < 6 && !anneau; i++) {
        await page9.keyboard.press("Shift+Tab");
        anneau = await page9.evaluate(() => { const f = document.querySelector(".ax-fil"), s = getComputedStyle(f); return f === document.activeElement ? [s.outlineStyle, s.outlineWidth, s.maskImage] : null; });
      }
      cas(`${taille} : fil_focus : le fil prend le focus au clavier, son anneau se voit`, anneau?.join() === "solid,2px,none", JSON.stringify(anneau));
      await capture9("fil-focus");
      traceAlix.fil = [];
      await charger();

      // 6. Échap depuis le bouton, puis depuis la page après un clic dans le fil ; jamais derrière une fenêtre ouverte.
      const ouvert = async () => await bouton9.getAttribute("aria-expanded") === "true";
      if (!await ouvert()) await bouton9.click();
      await page9.waitForTimeout(450);
      await bouton9.focus();
      await page9.keyboard.press("Escape");
      const duBouton = !await ouvert();
      if (await ouvert()) await bouton9.click();
      await bouton9.click();
      await page9.waitForTimeout(500);
      await page9.locator(".ax-msg .ax-bulle").last().click();
      await page9.evaluate(() => document.activeElement.blur());
      await page9.evaluate(() => A["recherche-form"]());
      await page9.locator("#voile").waitFor({ state: "visible" });
      await page9.evaluate(() => document.activeElement.blur());
      await page9.keyboard.press("Escape");
      await page9.waitForTimeout(100);
      const derriere = await ouvert();
      await page9.evaluate(() => { if (!document.getElementById("voile").hidden) A["annuler-fen"](); });
      await page9.locator("#voile").waitFor({ state: "hidden" }).catch(() => {});
      await page9.locator(".ax-msg .ax-bulle").last().click();
      await page9.keyboard.press("Escape");
      cas(`${taille} : echap_partout : depuis le bouton et depuis le fil cliqué ; une fenêtre ouverte se ferme seule`, duBouton && derriere && !await ouvert() && (await tenu()).startsWith("ax-bouton"), `${duBouton} ${derriere} ${await ouvert()} ${await tenu()}`);

      // Une pièce : sa croix la nomme, et le focus tient pendant la fin du dépôt.
      await charger();
      await page9.route("**/api/gestion/alix/pieces", async (r) => { await page9.waitForTimeout(500); return r.fulfill({ json: { piece: { id: "p-essai", nom: "mandat-essai.pdf", type: "application/pdf", genre: "document" } } }); });
      await page9.setInputFiles('[data-ax-fichier="document"]', { name: "mandat-essai.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
      const croix = page9.locator(".ax-piece-x");
      await croix.focus();
      await page9.waitForFunction(() => document.querySelector(".ax-jointe:not(.ax-en-depot)"), null, { timeout: 5000 });
      cas(`${taille} : piece_croix : « Retirer, mandat-essai.pdf », et le focus tient à la fin du dépôt`, await tenu() === "ax-piece-x|Retirer, mandat-essai.pdf", await tenu());
      if (doigt) cas(`${taille} : piece_cible : la croix fait au moins 44 px`, await croix.evaluate((e) => { const r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }));
      await capture9("piece");
      await presser(croix);
      cas(`${taille} : piece_retiree : le focus va ${doigt ? "au plus, sans le clavier" : "au champ"}`, (await tenu()).startsWith(doigt ? "ax-plus" : "ax-champ"), await tenu());

      // « Pas de réponse » et « Pas envoyé » : une seule voix, le fil ou l'annonce.
      await page9.evaluate(() => {
        window.__voix = [];
        const muet = (n) => { for (let e = n; e; e = e.parentElement) { const l = e.getAttribute("aria-live"); if (l) return l === "off"; if (["log", "status"].includes(e.getAttribute("role"))) return false; } return true; };
        // Une ligne posée dans une bulle qui entre au même instant se lit avec elle : une seule voix.
        new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (/Pas de réponse|Pas envoyé/.test(n.textContent) && !muet(m.target)
          && !ms.some((x) => [...x.addedNodes].some((y) => y !== n && y.contains(m.target)))) window.__voix.push(m.target.className); }).observe(document.body, { subtree: true, childList: true });
      });
      conversationAlix.panne = true;
      await champ.fill("Panne essai");
      await champ.press("Enter");
      await page9.locator(".ax-echec", { hasText: "Pas de réponse" }).waitFor({ timeout: 8000 });
      await page9.waitForTimeout(200);
      const voixPanne = await page9.evaluate(() => window.__voix.splice(0));
      conversationAlix.panne = false;
      await ctx9.setOffline(true);
      await champ.fill("Sans réseau\nessai");
      await champ.press("Enter");
      await page9.locator(".ax-echec", { hasText: "Pas envoyé" }).waitFor({ timeout: 8000 });
      await page9.waitForTimeout(200);
      const voixHors = await page9.evaluate(() => window.__voix.splice(0));
      cas(`${taille} : une_annonce : « Pas de réponse » et « Pas envoyé » dits une seule fois`, voixPanne.length === 1 && voixHors.length === 1, JSON.stringify([voixPanne, voixHors]));
      await capture9("pas-envoye");
      // « Réessayer » renvoie le message avec ses lignes ; le brouillon commencé entre-temps reste dans le champ.
      await champ.fill("Autre\nbrouillon");
      await page9.evaluate(() => Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false }));
      const avantReprise = await reponses();
      await ctx9.setOffline(false);
      await page9.waitForTimeout(300);
      await page9.evaluate(() => { delete navigator.onLine; });
      await presser(page9.locator(".ax-msg.greg.ax-echoue button", { hasText: "Réessayer" }).last());
      const repris = await finie(avantReprise);
      cas(`${taille} : reessayer_lignes : « Réessayer » renvoie les deux lignes, le brouillon reste dans le champ`, repris && conversationAlix.recus.at(-1).texte === "Sans réseau\nessai"
        && await champ.inputValue() === "Autre\nbrouillon" && await hauteur() > uneLigne, `${JSON.stringify(conversationAlix.recus.at(-1)?.texte)} ${JSON.stringify(await champ.inputValue())}`);
      cas(`${taille} : l'envoi, le champ, le focus : sans erreur dans la console`, !erreurs9.length, erreurs9.join(" / "));
    } finally {
      R2.objets.delete(LISTE_PANNEAU);
      gh.poser(CHEMIN_DONNEES, donneesAvant9);
      Object.assign(traceAlix, { actif: false, fil: [], rappels: [] });
      Object.assign(gestesAlix, { actif: false, fil: [] });
      piecesAlix.envoi = null;
      conversationAlix.panne = false;
      delete env.GESTION_ALIX_CLE;
      delete env.GESTION_ALIX_COMPTES;
      await ctx9.setOffline(false).catch(() => {});
      await ctx9.close();
    }
  }
} catch (e) {
  echecs.push("parcours interrompu : " + e.message.split("\n")[0]);
  console.log("  ÉCHEC parcours interrompu : " + e.message.split("\n")[0]);
} finally {
  await navigateur.close();
  serveur.close();
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
