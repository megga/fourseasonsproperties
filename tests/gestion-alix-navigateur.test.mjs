// Le panneau d'Alix dans un vrai navigateur (Playwright, Chromium), aux tailles de l'ordinateur et de l'iPhone : la revue
// du 23.12.2026, points 3 à 21. Le vrai worker sert la page sur les faux de tests/gestion-faux.mjs ; la porte du socle est
// une fausse, réglée par chaque essai (PORTE) : le fil par pages de 30, l'envoi préparé et son issue, une réponse retenue
// (retenir), perdue (porte.perdre) ou en panne (porte.panne).
//
// À part de `npm test` (il faut Chromium) : npm run test:navigateur
// Quelques sections seulement : SECTIONS=envoi,file node tests/gestion-alix-navigateur.test.mjs

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const importer = (...p) => import(pathToFileURL(path.join(...p)));
const worker = (await importer(SITE, "_worker.js")).default;
const { fabriquerHash } = await importer(SITE, "gestion", "serveur.mjs");
const { BIEN_ESSAI, fauxD1, fauxGithub, fauxR2, fauxGemini, JPEG } = await importer(ICI, "gestion-faux.mjs");
const { CHEMIN_DONNEES } = await importer(SITE, "gestion", "depot.mjs");
const { indexAvecModules } = await importer(SITE, "gestion", "modules.mjs");
const { lireClient } = await importer(RACINE, "scripts", "site-config.mjs");

const HOTE = "https://gestion.fourseasonsproperties.ch";
const EMAIL = "essai@navigateur.test";
const MDP = "mot-de-passe-du-parcours";
const COMPTE = "gregory-lyonnet";
const gh = fauxGithub(RACINE);
fauxGemini();
const R2 = fauxR2();
const D1 = await fauxD1();
await R2.put("acces/alix-panneau-comptes.json", JSON.stringify({ comptes: [COMPTE] }));
const DONNEES = JSON.stringify(gh.donnees(), null, 2) + "\n";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };

// ─── La fausse porte du socle ────────────────────────────────────
// Les secondes du socle, toujours plus grandes : un fil sans deux messages au même instant.
let dernier = 0;
const maintenant = () => (dernier = Math.max(Date.now() / 1000, dernier + 0.001));
const PAGE = 30;
let porte;
function porteNeuve(etat = {}) {
  porte = { fil: [], n: 0, recus: [], ensemble: 0, pire: 0, tours: new Map(), arretes: [], envoi: null, issue: null, etatEnvoi: null, gestes: [],
    rappels: [], appels: [], journal: [], lus: [], panne: {}, perdre: new Set(), barrieres: {}, repondre: (c) => ({ reponse: "Réponse à " + c.texte + "." }), ...etat };
}
porteNeuve();
/** La prochaine réponse de cette route attend ; rend la fonction qui la laisse partir. */
function retenir(cle) {
  let lacher;
  (porte.barrieres[cle] ??= []).push(new Promise((ok) => { lacher = ok; }));
  return lacher;
}
const meme = (a, b) => typeof a === "number" && typeof b === "number" && Math.round(a * 1000) === Math.round(b * 1000);
function ecrireAuFil(de, texte, plus = {}) {
  const m = { id: `${de === "greg" ? "g" : "a"}${++porte.n}`, de, genre: "texte", texte, quand: maintenant(), ...plus };
  porte.fil.push(m);
  return m;
}
const PORTE = {
  "GET /conversation": (u) => {
    const avant = Number(u.searchParams.get("avant")) || Infinity;
    const plus = porte.fil.filter((m) => m.quand < avant), page = plus.slice(-PAGE);
    return { messages: page, suite: plus.length > PAGE ? page[0].quand : null };
  },
  "POST /conversation": async (u, corps, barriere) => {
    porte.recus.push(corps);
    porte.pire = Math.max(porte.pire, ++porte.ensemble);
    ecrireAuFil("greg", corps.texte);
    const r = porte.repondre(corps);
    if (r.long) { porte.tours.set(corps.tour, { ...r, corps, lu: 0 }); porte.ensemble--; return Response.json({ en_cours: true }, { status: 202 }); }
    await barriere;
    porte.ensemble--;
    if (r.muet) return Response.json({ erreur: "endormie" }, { status: 503 });
    const a = ecrireAuFil("alix", r.reponse, r.echec ? { echec: true } : {});
    if (r.echec) return Response.json({ erreur: "l'agent n'a pas pu répondre", reponse: r.reponse }, { status: 503 });
    return { ...r, id: a.id, quand: a.quand };
  },
  "GET /conversation/tour": (u) => {
    const t = porte.tours.get(u.searchParams.get("tour"));
    if (!t) return Response.json({ erreur: "inconnu" }, { status: 404 });
    if (!t.finir) return { en_cours: true, etapes: t.etapes || [] };
    t.a ??= ecrireAuFil("alix", t.reponse);
    return { reponse: t.reponse, id: t.a.id, quand: t.a.quand };
  },
  "POST /conversation/arreter": (u, corps) => { porte.arretes.push(corps.tour); return { arrete: porte.tours.delete(corps.tour) }; },
  "POST /conversation/trace": (u, corps) => { const a = ecrireAuFil("alix", corps.texte, { genre: "trace" }); return { id: a.id, quand: a.quand }; },
  "GET /envoi": () => ({ envoi: porte.envoi, issue: porte.issue }),
  "POST /envoi": (u, corps) => {
    porte.gestes.push(corps);
    const e = porte.envoi;
    if (e && meme(e.quand, corps.quand)) {
      const etat = porte.etatEnvoi ?? (corps.geste === "envoyer" ? "envoye" : "annule");
      const rendu = { etat, nom: e.nom, numero: e.numero, slug: e.slug, document: !!e.document };
      if (etat === "echec") return rendu;
      porte.envoi = null;
      porte.issue = { ...rendu, quand: e.quand, recherche: null, par: "panneau", fini: maintenant() };
      return rendu;
    }
    if (porte.issue && meme(porte.issue.quand, corps.quand)) return { ...porte.issue, deja: true };
    return { etat: "aucun", nom: null, numero: null, slug: null };
  },
  "POST /dictee": () => { const jeton = "jeton" + "x".repeat(20); return { jeton, adresse: `wss://api.elevenlabs.io/v1/speech-to-text/realtime?token=${jeton}`, mots: [], duree: 300 }; },
  "GET /rappels": () => ({ rappels: porte.rappels, heure: "09:00" }),
  "GET /appels": () => ({ appels: porte.appels }),
  "GET /journal": () => ({ periode: "", total: porte.journal.length, personnes: porte.journal }),
};
{
  const vrai = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://porte.socle.test/")) return vrai(url, init);
    const u = new URL(String(url)), cle = `${init?.method || "GET"} ${u.pathname.replace(/^\/site\/[^/]+/, "")}`, ici = porte;
    ici.lus.push(cle + u.search);
    const barriere = ici.barrieres[cle]?.shift();
    if (barriere && cle !== "POST /conversation") await barriere;
    if (ici.panne[cle]) return Response.json({ erreur: "panne" }, { status: ici.panne[cle] });
    if (cle !== "GET /journal" && cle !== "POST /dictee" && !/^v3:[a-z0-9][a-z0-9._-]{0,79}:[0-9]+:[0-9a-f]{64}$/.test(init?.headers?.["x-gestion-compte"] ?? "")) return Response.json({ erreur: "compte refusé" }, { status: 403 });
    if (!PORTE[cle]) return Response.json({ erreur: "inconnu" }, { status: 404 });
    const r = await PORTE[cle](u, init?.body ? JSON.parse(init.body) : null, barriere);
    if (ici.perdre.delete(cle)) throw new TypeError("réponse perdue");
    return r instanceof Response ? r : Response.json(r);
  };
}

// ─── Le worker et son serveur local ──────────────────────────────
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: COMPTE, email: EMAIL, role: "admin", hash: await fabriquerHash(MDP) }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30), PHOTOS: R2, RECHERCHES: D1,
  ACCES_SECRET: "a".repeat(40), COMPTEURS: D1,
  SOCLE_URL: "https://porte.socle.test", SOCLE_SITE_CLE: "c".repeat(40), GESTION_PANNEAU_CLE: "p".repeat(40),
  ASSETS: {
    fetch(requete) {
      let p = decodeURIComponent(new URL(requete.url).pathname);
      if (p.endsWith("/")) p += "index.html";
      const f = path.join(SITE, p);
      if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response("absent", { status: 404 });
      const corps = p === "/gestion/index.html" ? indexAvecModules(fs.readFileSync(f, "utf8"), lireClient("fourseasons").modules) : fs.readFileSync(f);
      return new Response(corps, { headers: { "content-type": TYPES[path.extname(f)] || "application/octet-stream" } });
    },
  },
};
const serveur = http.createServer(async (req, res) => {
  const morceaux = [];
  for await (const m of req) morceaux.push(m);
  const entetes = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (k !== "host") entetes.set(k, Array.isArray(v) ? v.join(", ") : v);
  if (entetes.has("origin")) entetes.set("origin", HOTE);
  const r = await worker.fetch(new Request(HOTE + req.url, { method: req.method, headers: entetes,
    body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(morceaux), duplex: "half" }), env);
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
let titre = "";
function cas(nom, ok, detail) {
  if (ok) reussis++;
  else echecs.push(`${titre} : ${nom}`);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}${!ok && detail !== undefined ? " : " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""}`);
}

let navigateur;
try {
  navigateur = await chromium.launch();
} catch (e) {
  console.error("Chromium introuvable : npx playwright install chromium\n" + String(e.message).split("\n")[0]);
  serveur.close();
  process.exit(1);
}

// ─── Une page neuve ──────────────────────────────────────────────
const erreurs = [];
const TAILLES = {
  ordi: { viewport: { width: 1440, height: 900 } },
  tel: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
};
// La dictée : un micro qui rend un son continu (refusé si __refus), et le service de transcription, qui n'ouvre sa session
// que quand l'essai le dit (__ws.demarrer) et fige le provisoire au « commit ».
const FAUSSE_DICTEE = () => {
  window.WebSocket = class {
    constructor() { this.readyState = 0; this.recus = []; this.p = ""; window.__ws = this; }
    send(t) { const m = JSON.parse(t); this.recus.push(m); if (m.commit) setTimeout(() => this.fige(this.p || window.__dit || ""), 30); }
    close() { this.readyState = 3; setTimeout(() => this.onclose && this.onclose({}), 0); }
    demarrer() { this.readyState = 1; this.dire({ message_type: "session_started" }); }
    dire(m) { if (this.onmessage) this.onmessage({ data: JSON.stringify(m) }); }
    partiel(t) { this.p = t; this.dire({ message_type: "partial_transcript", text: t }); }
    fige(t) { this.p = ""; this.dire({ message_type: "committed_transcript", text: t }); }
  };
  // Les notes jouées au clic (le faux micro garde ses 440 Hz).
  window.__sons = [];
  const jouer = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (t) { if (this.frequency.value !== 440) window.__sons.push(Math.round(this.frequency.value)); return jouer.call(this, t); };
  if (!navigator.mediaDevices) return;
  navigator.mediaDevices.getUserMedia = async () => {
    if (window.__micro) await window.__micro;
    if (window.__refus) throw new DOMException("refusé", "NotAllowedError");
    const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination();
    o.connect(d); o.start();
    return d.stream;
  };
};
async function connecter(taille) {
  // Sans animation, une réponse s'écrit d'un coup ; les essais de l'écriture mot à mot la rallument.
  const contexte = await navigateur.newContext({ ...TAILLES[taille], reducedMotion: "reduce" });
  await contexte.addInitScript(() => {
    try { localStorage.setItem("fsp-nouveautes-vues", "1"); } catch {}
    // « Appeler » (tel:) et « WhatsApp » (wa.me) ne quittent pas la page.
    document.addEventListener("click", (e) => { const a = e.target.closest && e.target.closest('a[href^="tel:"], a[href^="https://wa.me/"]'); if (a) e.preventDefault(); }, true);
  });
  await contexte.addInitScript(FAUSSE_DICTEE);
  const p = await contexte.newPage();
  p.setDefaultTimeout(5000);
  p.taille = taille;
  p.on("pageerror", (e) => erreurs.push(`${titre} : ${e.message}`));
  await p.goto(ADRESSE + "/gestion/connexion");
  await p.fill('input[name="email"]', EMAIL);
  await p.fill('input[name="pass"]', MDP);
  await Promise.all([p.waitForURL(/\/gestion\/$/), p.locator('#formulaire [type="submit"]').click()]);
  await prete(p);
  return p;
}
const prete = (p) => p.waitForFunction(() => typeof S !== "undefined" && S.pret && !!document.getElementById("ax-bouton"));
/** La gestion rouverte comme la première fois : la base, les demandes et ce navigateur vidés, la porte réglée par `etat`. */
async function neuve(p, etat) {
  await p.goto(ADRESSE + "/gestion/app/alix.css");
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  porteNeuve(etat);
  D1.sqlite.exec("PRAGMA foreign_keys = OFF");
  for (const { name } of D1.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()) D1.sqlite.exec(`DELETE FROM "${name}"`);
  D1.sqlite.exec("PRAGMA foreign_keys = ON");
  for (const cle of [...R2.objets.keys()]) if (cle.startsWith("demandes/")) R2.objets.delete(cle);
  if (gh.fichiers[CHEMIN_DONNEES] !== DONNEES) gh.poser(CHEMIN_DONNEES, DONNEES);
  await p.context().setOffline(false);
  await p.goto(ADRESSE + "/gestion/");
  await prete(p);
}
const recharger = async (p) => { await p.reload(); await prete(p); };

// ─── Ce qu'on fait et ce qu'on lit dans le panneau ───────────────
const attendre = (p, f, arg, ms = 4000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
const calme = (p) => p.waitForTimeout(150);
const ouvrir = async (p) => { await p.click("#ax-bouton"); await p.waitForFunction(() => document.body.classList.contains("ax-ouvert")); await attendre(p, () => !document.querySelector(".ax-fil-in[aria-busy]")); };
const fermer = async (p) => { await p.click("#ax-bouton"); await p.waitForFunction(() => !document.body.classList.contains("ax-ouvert")); };
/** Le fil affiché : « G … » (Greg), « A … » (Alix), « … » (les trois points), avec la marque de chaque message. */
const fil = (p) => p.evaluate(() => [...document.querySelectorAll(".ax-fil-in > .ax-msg")].filter((e) => !e.hidden).map((e) => {
  if (e.querySelector(".ax-ecrit")) return "…";
  if (e.classList.contains("ax-compose-m")) return "fiche";
  const marques = [...e.querySelectorAll(".ax-meta-l > .ax-echec, [data-ax-reessayer]")].map((x) => x.textContent).join(", ");
  return (e.classList.contains("greg") ? "G " : "A ") + e.querySelector(".ax-bulle").textContent.replace(/\u00a0/g, " ") + (marques ? ` [${marques}]` : "");
}));
const filEst = async (p, voulu, ms = 4000) => {
  const t = Date.now();
  let vu;
  do { vu = await fil(p); if (JSON.stringify(vu) === JSON.stringify(voulu)) return true; await p.waitForTimeout(40); } while (Date.now() - t < ms);
  console.log("   fil :", JSON.stringify(vu));
  return false;
};
const boutonEnvoi = (p) => p.evaluate(() => { const b = document.querySelector(".ax-envoyer"); return b.getAttribute("aria-label") + (b.disabled ? " éteint" : ""); });
const ecrire = async (p, texte) => { await p.fill("#ax-champ", texte); await p.press("#ax-champ", "Enter"); };
/** Le message est à l'écran avant d'arriver à la porte : on attend le premier, puis on compte. */
const recus = async (p, n = 1, ms = 4000) => { for (const t = Date.now(); porte.recus.length < n && Date.now() - t < ms;) await p.waitForTimeout(40); return porte.recus.length; };
const lignes = (p) => p.evaluate(() => [...document.querySelectorAll(".ax-taches .ax-tache")].map((t) => ({ id: t.dataset.axTache, nom: t.querySelector(".ax-tache-nom").textContent.replace(/\u00a0/g, " "),
  quoi: t.querySelector(".ax-tache-quoi").textContent.replace(/\u00a0/g, " "), err: t.querySelector(".ax-tache-err")?.textContent ?? "" })));
const tache = (p, genre) => p.locator(`.ax-taches [data-ax-tache^="${genre}-"]`);
/** Comme la page qui revient à l'écran : le fil se relit tout de suite, sans attendre les 30 secondes. */
const relire = (p) => p.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
/** « À traiter » relu, comme en rouvrant le panneau. */
async function relireLignes(p) {
  const lues = () => porte.lus.filter((x) => x === "GET /rappels").length, avant = lues();
  await fermer(p);
  await ouvrir(p);
  for (let i = 0; i < 60 && lues() === avant; i++) await p.waitForTimeout(40);
  await calme(p);
}
const joindre = async (p) => {
  await p.setInputFiles('[data-ax-fichier="document"]', { name: "vue.jpg", mimeType: "image/jpeg", buffer: Buffer.from(JPEG) });
  await p.waitForSelector(".ax-jointe:not(.ax-en-depot)");
};
/** Le premier message entier en vue, et sa hauteur dans le fil ; de combien il a bougé depuis. */
const enVue = (p) => p.evaluate(() => {
  const h = document.querySelector(".ax-fil").getBoundingClientRect().top;
  const m = [...document.querySelectorAll(".ax-fil-in > .ax-msg:not([hidden])")].find((e) => e.getBoundingClientRect().top >= h + 24);
  return m ? { texte: m.querySelector(".ax-bulle").textContent, haut: m.getBoundingClientRect().top - h } : null;
});
const bouge = (p, avant) => p.evaluate((a) => {
  const h = document.querySelector(".ax-fil").getBoundingClientRect().top;
  const m = [...document.querySelectorAll(".ax-fil-in > .ax-msg")].find((e) => e.querySelector(".ax-bulle")?.textContent === a.texte);
  return m ? Math.round(Math.abs(m.getBoundingClientRect().top - h - a.haut)) : 9999;
}, avant);
const monter = async (p, y) => { await p.evaluate((d) => { document.querySelector(".ax-fil").scrollTop = -d; }, y); await p.waitForTimeout(80); };
const etoile = (p) => p.evaluate(() => { const b = document.getElementById("ax-bouton"); return (b.classList.contains("ax-nonlu") ? "neuve " : "") + b.getAttribute("aria-label"); });

// Ce que les essais posent : un fil passé, un envoi préparé, une demande du site, une relance, une fiche en brouillon.
/** `n` messages d'il y a deux jours, un par minute, Greg et Alix l'un après l'autre ; `mots` : {rang: texte}. */
function filPasse(n, mots = {}) {
  const depart = Date.now() / 1000 - 2 * 86400;
  return Array.from({ length: n }, (_, i) => ({ id: "h" + i, de: i % 2 ? "alix" : "greg", genre: "texte", quand: depart + i * 60,
    texte: mots[i] ?? (i % 2 ? `Voici la réponse numéro ${i}, sur deux lignes au moins pour que le fil prenne de la hauteur dans le panneau.` : `Question numéro ${i}`) }));
}
const CLIENTE = { nom: "Claire Envoi", numero: "+41790000061" };
const envoiPrepare = (plus = {}) => ({ ...CLIENTE, sujet: "message", document: null, quand: maintenant(), slug: null, titre: null, mot_de_passe: false,
  texte: "Bonjour Claire, la villa est toujours disponible. Souhaitez-vous la visiter ?", depart: null, ...plus });
async function demande({ nom, telephone, slug = BIEN_ESSAI.slug, jours = 0 }) {
  const recue = new Date(Date.now() - jours * 864e5).toISOString();
  await R2.put(`demandes/${recue.slice(0, 10)}/${recue.replace(/[:.]/g, "-")}-${Math.random().toString(16).slice(2, 10).padEnd(8, "0")}.json`,
    JSON.stringify({ nom, email: "visiteur@essai.test", telephone, chemin: `/property/${slug}`, langue: "fr", recue }));
}
const relance = (p, nom, telephone, jours = 1) => p.evaluate(([n, t, r]) => API.enregistrerRecherche(null, { client: { nom: n, telephone: t }, criteres: { communes: ["Nulle-Part-Essai"] }, suivi: { statut: "active", relance: r } }),
  [nom, telephone, new Date(Date.now() - jours * 864e5).toISOString().slice(0, 10)]);
function modifierAnnonce(slug, f) {
  const d = gh.donnees();
  f(d.annonces.find((a) => a.slug === slug));
  gh.poser(CHEMIN_DONNEES, JSON.stringify(d, null, 2) + "\n");
}

// ─── Les essais ──────────────────────────────────────────────────
const SECTIONS = {
  // Julien, 24.12.2026 : le micro répond au clic, un égaliseur au lieu du minuteur, « Envoyer » sans arrêter la dictée.
  async dictee(p, taille) {
    const micro = () => p.evaluate(() => { const b = document.querySelector(".ax-dictee button"); return [b.className, b.getAttribute("aria-label"), b.textContent, b.querySelectorAll(".ax-egaliseur i").length].join("|"); });
    const cliquer = () => p.click(".ax-dictee button");
    const capte = () => attendre(p, () => !!document.querySelector(".ax-ecoute:not(.ax-ouvre)"));
    const wsLa = () => attendre(p, () => !!window.__ws);
    const image = async (nom) => { if (process.env.CAPTURES) await p.locator(".ax-saisie").screenshot({ path: path.join(process.env.CAPTURES, `dictee-${taille}-${nom}.png`) }); };
    await neuve(p);
    await ouvrir(p);
    await image("0-repos");
    // Le micro qui tarde : la pastille grise tout de suite, « Envoyer » éteint.
    await p.evaluate(() => { window.__micro = new Promise((ok) => { window.__ouvrirMicro = ok; }); });
    let lacher = retenir("POST /dictee");
    await cliquer();
    cas("au clic, la pastille est là, grise, le micro pas encore ouvert", await micro() === "ax-ecoute ax-ouvre|Dicter||9" && await boutonEnvoi(p) === "Envoyer éteint", await micro());
    cas("un son au clic : deux notes montantes", (await p.evaluate(() => __sons.join())) === "587,880");
    const large = await p.evaluate(() => document.querySelector(".ax-ecoute").getBoundingClientRect().width);
    await image("1-ouverture");
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await p.evaluate(() => window.__ouvrirMicro());
    cas("le micro ouvert, l'écoute commence sans attendre la session", await capte() && !(await p.evaluate(() => !!window.__ws)) && await micro() === "ax-ecoute|Arrêter la dictée||9", await micro());
    cas("l'égaliseur suit la voix", await attendre(p, () => [...document.querySelectorAll(".ax-egaliseur i")].every((b) => new DOMMatrix(getComputedStyle(b).transform).d > 0.7)));
    cas("la pastille garde sa largeur", Math.abs(await p.evaluate(() => document.querySelector(".ax-ecoute").getBoundingClientRect().width) - large) < 0.5);
    await image("2-ecoute");
    await p.emulateMedia({ reducedMotion: "reduce" });
    cas("« Envoyer » marche dès que le micro capte", await boutonEnvoi(p) === "Envoyer");
    // Envoyé avant même que la session soit ouverte.
    await p.evaluate(() => { window.__dit = "Bonjour Alix"; });
    await p.click(".ax-envoyer");
    cas("envoyé avant la session : le micro se ferme, rien ne part encore", (await micro()).startsWith("ax-rond|Dicter") && await boutonEnvoi(p) === "Envoyer éteint" && porte.recus.length === 0, await micro());
    lacher();
    await wsLa();
    await p.evaluate(() => window.__ws.demarrer());
    cas("…puis le message part avec ce qui a été dit, une fois", await filEst(p, ["G Bonjour Alix", "A Réponse à Bonjour Alix."]) && porte.recus.length === 1 && porte.recus[0].texte === "Bonjour Alix", porte.recus);
    cas("…le champ est vide, le micro prêt", await p.inputValue("#ax-champ") === "" && (await micro()).startsWith("ax-rond|Dicter") && !(await p.evaluate(() => document.getElementById("ax-champ").readOnly)));

    // Pendant l'écoute, à la suite d'un texte écrit : un seul clic, le texte tel que dicté.
    await p.evaluate(() => { window.__ws = null; window.__dit = ""; window.__micro = null; });
    await p.fill("#ax-champ", "Pour Claire :");
    await cliquer();
    await capte(); await wsLa();
    await p.evaluate(() => { __ws.demarrer(); __ws.fige("euh rappelle-la"); __ws.partiel("demain à dix heures"); });
    cas("le texte arrive en direct", await attendre(p, () => document.getElementById("ax-champ").value === "Pour Claire : euh rappelle-la demain à dix heures"));
    await image("3-texte");
    // Mesuré dans la page, du clic à la bulle : sur une machine chargée, l'attente de Playwright ajoutait plus d'une
    // demi-seconde à une bulle posée en 0,45 s (24.12.2026).
    await p.evaluate(() => {
      window.__envoi = new Promise((ok) => {
        let clic = 0;
        document.querySelector(".ax-envoyer").addEventListener("click", () => { clic = performance.now(); }, { capture: true, once: true });
        new MutationObserver((_, o) => {
          const m = [...document.querySelectorAll(".ax-msg.greg")].at(-1);
          if (clic && m && m.textContent.includes("Pour Claire")) { o.disconnect(); ok(Math.round(performance.now() - clic)); }
        }).observe(document.body, { childList: true, subtree: true });
      });
    });
    await p.click(".ax-envoyer");
    const duree = await p.evaluate(() => Promise.race([window.__envoi, new Promise((non) => setTimeout(() => non(null), 4000))]));
    // La bulle se pose avant que le message arrive au serveur.
    for (let k = 0; k < 40 && porte.recus.length < 2; k++) await p.waitForTimeout(50);
    cas("« Envoyer » pendant la dictée : un clic, tel que dicté, sans remise au propre", porte.recus.at(-1).texte === "Pour Claire : euh rappelle-la demain à dix heures" && !porte.lus.some((x) => x.includes("propre")), porte.recus.at(-1));
    cas("…en moins d'une seconde", duree !== null && duree < 1000, duree);

    // Arrêter sans envoyer : le texte reste dans le champ.
    await p.evaluate(() => { window.__ws = null; });
    await cliquer();
    await capte(); await wsLa();
    await p.evaluate(() => { __ws.demarrer(); __ws.partiel("À relire"); window.__sons = []; });
    await cliquer();
    cas("un son au second clic : deux notes descendantes", (await p.evaluate(() => __sons.join())) === "880,587");
    const n = porte.recus.length;
    cas("arrêter laisse le texte dans le champ, sans l'envoyer", await attendre(p, () => { const c = document.getElementById("ax-champ"); return c.value === "À relire" && !c.readOnly; }) && porte.recus.length === n && await boutonEnvoi(p) === "Envoyer");

    // Annulé pendant l'ouverture, puis le micro refusé : rien ne part.
    await p.evaluate(() => { window.__micro = new Promise((ok) => { window.__ouvrirMicro = ok; }); });
    await cliquer(); await cliquer();
    await p.evaluate(() => window.__ouvrirMicro());
    await calme(p);
    cas("un second clic avant l'ouverture annule", (await micro()).startsWith("ax-rond|Dicter") && await p.inputValue("#ax-champ") === "À relire");
    await p.evaluate(() => { window.__micro = null; window.__refus = true; });
    await cliquer();
    cas("le micro refusé se dit, le texte écrit reste", await attendre(p, () => /Le micro est bloqué/.test(document.querySelector(".ax-saisie").textContent)) && await p.inputValue("#ax-champ") === "À relire" && porte.recus.length === n);
  },
  // Point 3 : la réponse d'un geste se perd ; point 3 des décisions : « Pas fait. Réessayez. »
  async envoi(p) {
    const parti = `J’ai envoyé le message à ${CLIENTE.nom} sur WhatsApp.`;
    await neuve(p, { envoi: envoiPrepare() });
    await ouvrir(p);
    await tache(p, "e").waitFor();
    porte.perdre.add("POST /envoi");
    await tache(p, "e").getByRole("button", { name: "Envoyer" }).click();
    cas("la réponse d'« Envoyer » se perd : la phrase d'Alix entre au fil, sans second geste", await filEst(p, ["A " + parti]));
    cas("…et la ligne s'en va, le message n'est parti qu'une fois", await attendre(p, () => !document.querySelector('.ax-taches [data-ax-tache^="e-"]')) && porte.gestes.length === 1, porte.gestes.length);

    await neuve(p, { envoi: envoiPrepare() });
    await ouvrir(p);
    await tache(p, "e").waitFor();
    const quand = porte.envoi.quand;
    PORTE["POST /envoi"] = ((vraie) => (u, c) => { porte.gestes.push(c); PORTE["POST /envoi"] = vraie; porte.envoi = { ...porte.envoi, depart: "en_cours" }; throw new TypeError("réponse perdue"); })(PORTE["POST /envoi"]);
    await tache(p, "e").getByRole("button", { name: "Envoyer" }).click();
    cas("l'issue pas encore connue : « Pas de réponse » sous la ligne, une fois, jamais « Pas fait »", await attendre(p, () => document.querySelectorAll(".ax-tache-err").length === 1 && document.querySelector(".ax-tache-err").textContent === "Pas de réponse"), await lignes(p));
    porte.envoi = null;
    porte.issue = { quand, etat: "envoye", nom: CLIENTE.nom, numero: CLIENTE.numero, slug: null, document: false, recherche: null, par: "panneau", fini: maintenant() };
    // Une lecture partie avant l'issue rend l'ancien état, et la page n'en lance pas une seconde pendant ce temps : on relit.
    for (let i = 0; i < 6 && !(await fil(p)).length; i++) { await relire(p); await p.waitForTimeout(500); }
    cas("…puis l'issue connue s'écrit au fil d'elle-même, et la ligne s'en va", await filEst(p, ["A " + parti]) && await attendre(p, () => !document.querySelector(".ax-taches .ax-tache")), await lignes(p));

    await neuve(p, { envoi: envoiPrepare({ depart: "incertain" }) });
    await ouvrir(p);
    cas("un envoi dont l'issue est inconnue le dit dès l'ouverture, « Envoyer » reste", await attendre(p, () => document.querySelector(".ax-tache-err")?.textContent === "Pas de réponse") && await tache(p, "e").getByRole("button", { name: "Envoyer" }).count() === 1);

    await neuve(p, { envoi: envoiPrepare(), etatEnvoi: "echec" });
    await ouvrir(p);
    await tache(p, "e").getByRole("button", { name: "Envoyer" }).click();
    cas("un vrai refus : « Pas fait. Réessayez. », et la ligne reste", await attendre(p, () => document.querySelector(".ax-tache-err")?.textContent === "Pas fait. Réessayez."), await lignes(p));

    await neuve(p, { envoi: envoiPrepare(), rappels: [{ id: "r1", texte: "rappeler le notaire", etat: "envoye", quand: maintenant() }] });
    await ouvrir(p);
    await tache(p, "p").waitFor();
    porte.panne["GET /envoi"] = 503;
    porte.rappels = [];
    await relire(p);
    await fermer(p); await ouvrir(p);
    cas("la source de l'envoi en panne : sa ligne reste, celle du rappel terminé ailleurs s'en va",
      await attendre(p, () => !document.querySelector('.ax-taches [data-ax-tache^="p-"]')) && (await lignes(p)).map((l) => l.id[0]).join() === "e", await lignes(p));
    await tache(p, "e").getByRole("button", { name: "Envoyer" }).click();
    cas("…son geste n'a pas de réponse : « Pas de réponse », et rien n'est parti", await attendre(p, () => document.querySelector(".ax-tache-err")?.textContent === "Pas de réponse") && porte.gestes.length === 0, await lignes(p));
  },

  // Point 4 : écrire pendant qu'Alix répond.
  async file(p) {
    await neuve(p);
    await ouvrir(p);
    let un = retenir("POST /conversation"), deux = retenir("POST /conversation");
    await ecrire(p, "Un");
    await filEst(p, ["G Un", "…"]);
    cas("Alix répond, le champ vide : le bouton arrête", await boutonEnvoi(p) === "Arrêter", await boutonEnvoi(p));
    await p.fill("#ax-champ", "Deux");
    cas("…du texte dans le champ : le bouton envoie", await boutonEnvoi(p) === "Envoyer", await boutonEnvoi(p));
    await p.press("#ax-champ", "Enter");
    cas("Entrée pose le message au fil, sous les trois points, sans rien arrêter", await filEst(p, ["G Un", "…", "G Deux"]) && await p.inputValue("#ax-champ") === "" && await recus(p) === 1 && await boutonEnvoi(p) === "Arrêter");
    await p.fill("#ax-champ", "Trois");
    await p.click(".ax-envoyer");
    cas("un clic sur le bouton envoie aussi", await filEst(p, ["G Un", "…", "G Deux", "G Trois"]) && porte.arretes.length === 0);
    un();
    cas("la réponse se pose sous son message, et le suivant part de lui-même", await filEst(p, ["G Un", "A Réponse à Un.", "G Deux", "…", "G Trois"]));
    deux();
    cas("…jusqu'au dernier, chaque réponse sous le sien", await filEst(p, ["G Un", "A Réponse à Un.", "G Deux", "A Réponse à Deux.", "G Trois", "A Réponse à Trois."]));
    cas("…un tour à la fois, dans l'ordre", porte.pire === 1 && porte.recus.map((r) => r.texte).join() === "Un,Deux,Trois", [porte.pire, porte.recus.map((r) => r.texte)]);
    await fermer(p); await ouvrir(p);
    cas("le fil relu dans le même ordre", await filEst(p, ["G Un", "A Réponse à Un.", "G Deux", "A Réponse à Deux.", "G Trois", "A Réponse à Trois."]));

    await neuve(p);
    await ouvrir(p);
    un = retenir("POST /conversation");
    await p.fill("#ax-champ", "Un");
    await p.dblclick(".ax-envoyer");
    await calme(p);
    cas("un double clic sur « Envoyer » n'arrête pas Alix", await filEst(p, ["G Un", "…"], 500) && await boutonEnvoi(p) === "Arrêter" && porte.recus.length === 1, await boutonEnvoi(p));
    un();

    await neuve(p);
    await ouvrir(p);
    un = retenir("POST /conversation");
    await ecrire(p, "Un");
    await ecrire(p, "Deux");
    await p.click(".ax-envoyer");
    un();
    cas("« Arrêter », puis le message qui attendait part", await filEst(p, ["G Un", "A Réponse à Un.", "G Deux", "A Réponse à Deux."]));

    await neuve(p);
    await ouvrir(p);
    un = retenir("POST /conversation");
    await ecrire(p, "Un");
    await ecrire(p, "Deux");
    await p.context().setOffline(true);
    await p.evaluate(() => window.dispatchEvent(new Event("offline")));
    un();
    cas("le réseau tombe : le message qui attendait est « Pas envoyé »", await attendre(p, () => [...document.querySelectorAll(".ax-msg.greg")].at(-1).querySelector(".ax-echec")?.textContent === "Pas envoyé"), await fil(p));
    await p.context().setOffline(false);
    cas("…et repart au retour du réseau", await attendre(p, () => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].some((b) => b.textContent === "Réponse à Deux.")), await fil(p));

    await neuve(p);
    await ouvrir(p);
    un = retenir("POST /conversation");
    await ecrire(p, "Un");
    await ecrire(p, "Deux");
    await recharger(p);
    un();
    await ouvrir(p);
    cas("la page rechargée : le message qui attendait revient « Pas envoyé », avec « Réessayer »", await attendre(p, () => [...document.querySelectorAll(".ax-msg.greg")].some((e) => e.querySelector(".ax-bulle").textContent === "Deux" && e.querySelector("[data-ax-reessayer]"))), await fil(p));
    cas("…et n'est parti qu'après lui", porte.recus.map((r) => r.texte).join() === "Un", porte.recus.map((r) => r.texte));
    await p.locator(".ax-msg.greg", { hasText: "Deux" }).locator("[data-ax-reessayer]").click();
    cas("…une seule fois", await attendre(p, () => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].some((b) => b.textContent === "Réponse à Deux.")) && porte.recus.map((r) => r.texte).join() === "Un,Deux", porte.recus.map((r) => r.texte));

    await neuve(p, { repondre: (c) => (/fiche/.test(c.texte) ? { long: true, reponse: "La voici.", etapes: [{ code: "texte", n: 0 }] } : { reponse: "Bien." }) });
    await ouvrir(p);
    await ecrire(p, "Fais une fiche");
    await ecrire(p, "Et les photos ?");
    cas("la fiche qui se compose reste sous son message, au-dessus de celui qui attend", await filEst(p, ["G Fais une fiche", "fiche", "G Et les photos ?"], 6000));
    [...porte.tours.values()][0].finir = true;
    cas("…puis sa réponse prend sa place, et le suivant part", await filEst(p, ["G Fais une fiche", "A La voici.", "G Et les photos ?", "A Bien."], 6000));
  },

  // Un « Oui » écrit avant l'aperçu ne le confirme pas : un message qui a attendu porte l'heure du dernier message d'Alix lu.
  async lu(p) {
    const filLu = () => ({ fil: [{ id: "a0", de: "alix", genre: "texte", texte: "Bonjour.", quand: maintenant() - 60 }] }), ms = (v) => Math.floor(v * 1000);
    const deBase = () => ms(porte.fil[0].quand), vus = () => porte.recus.map((c) => (c.vu === undefined ? null : ms(c.vu + 0.0001)));
    await neuve(p, filLu());
    await ouvrir(p);
    await filEst(p, ["A Bonjour."]);
    let un = retenir("POST /conversation");
    await ecrire(p, "Envoie la fiche");
    await ecrire(p, "Oui");
    un();
    await filEst(p, ["A Bonjour.", "G Envoie la fiche", "A Réponse à Envoie la fiche.", "G Oui", "A Réponse à Oui."]);
    cas("écrit pendant qu'Alix répondait : il porte l'heure du message lu, d'avant sa réponse", JSON.stringify(vus()) === JSON.stringify([null, deBase()]), [vus(), deBase()]);
    await ecrire(p, "Merci");
    await filEst(p, ["A Bonjour.", "G Envoie la fiche", "A Réponse à Envoie la fiche.", "G Oui", "A Réponse à Oui.", "G Merci", "A Réponse à Merci."]);
    cas("…écrit après avoir lu : rien de plus ne part", vus().length === 3 && vus()[2] === null, vus());

    await neuve(p, filLu());
    await ouvrir(p);
    await filEst(p, ["A Bonjour."]);
    await p.context().setOffline(true);
    await ecrire(p, "Envoie la fiche");
    await ecrire(p, "Oui");
    await p.context().setOffline(false);
    await filEst(p, ["A Bonjour.", "G Envoie la fiche", "A Réponse à Envoie la fiche.", "G Oui", "A Réponse à Oui."]);
    cas("…écrits hors ligne, partis au retour du réseau : de même", JSON.stringify(vus()) === JSON.stringify([deBase(), deBase()]), [vus(), deBase()]);

    await neuve(p, filLu());
    await ouvrir(p);
    await filEst(p, ["A Bonjour."]);
    un = retenir("POST /conversation");
    await ecrire(p, "Envoie la fiche");
    await ecrire(p, "Oui");
    await recharger(p);
    un();
    await ouvrir(p);
    await attendre(p, () => [...document.querySelectorAll(".ax-msg.greg")].some((e) => e.querySelector(".ax-bulle").textContent === "Oui" && e.querySelector("[data-ax-reessayer]")));
    await p.locator(".ax-msg.greg", { hasText: "Oui" }).locator("[data-ax-reessayer]").click();
    await attendre(p, () => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].some((b) => b.textContent === "Réponse à Oui."));
    cas("…la page rechargée entre-temps : l'heure est gardée avec lui", vus()[1] === deBase(), [vus(), deBase()]);

    // Un tour sans réponse, fini par l'excuse d'Alix ou arrêté ne montre rien de ce qu'il a préparé.
    const excuse = "Je n’ai pas pu traiter ta demande.", dits = (t, n) => attendre(p, ([t, n]) => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].filter((b) => b.textContent === t).length === n, [t, n]);
    await neuve(p, { ...filLu(), repondre: (c) => (/fiche/.test(c.texte) ? { echec: true, reponse: excuse } : /photos/.test(c.texte) ? { long: true, reponse: "Les voici." } : { reponse: `Réponse à ${c.texte}.` }) });
    await ouvrir(p);
    await filEst(p, ["A Bonjour."]);
    await ecrire(p, "Envoie la fiche");
    await attendre(p, () => document.querySelector("[data-ax-reessayer]"));
    await ecrire(p, "Oui");
    await dits("Réponse à Oui.", 1);
    cas("écrit sous un message sans réponse : il porte l'heure du message lu avant lui", vus()[1] === deBase(), [vus(), deBase()]);
    await ecrire(p, "Merci");
    await dits("Réponse à Merci.", 1);
    cas("…puis une vraie réponse lue : rien de plus ne part", vus().length === 3 && vus()[2] === null, vus());
    await ecrire(p, "Encore la fiche");
    await attendre(p, () => document.querySelector("[data-ax-reessayer]"));
    await recharger(p);
    await ouvrir(p);
    const lue = () => ms(porte.fil.findLast((m) => m.texte === "Réponse à Merci.").quand), sous = await dits(excuse, 2);
    un = retenir("POST /conversation");
    await ecrire(p, "Bon");
    await ecrire(p, "Oui");
    un();
    await dits("Réponse à Oui.", 2);
    cas("…sous l'excuse relue au fil : de même, et pour celui qui attend", sous && vus().length === 6 && vus()[4] === lue() && vus()[5] === lue(), [sous, vus(), lue()]);
    await ecrire(p, "Et ses photos ?");
    await p.waitForTimeout(700);
    await p.click(".ax-envoyer");
    const arrete = await attendre(p, () => !document.querySelector(".ax-ecrit") && document.querySelector(".ax-envoyer").getAttribute("aria-label") !== "Arrêter");
    await ecrire(p, "Oui");
    await dits("Réponse à Oui.", 3);
    const avantArret = ms(porte.fil.filter((m) => m.texte === "Réponse à Oui.")[1].quand);
    cas("…après « Arrêter » : de même", arrete && porte.arretes.length === 1 && vus().length === 8 && vus()[7] === avantArret, [arrete, vus(), avantArret]);
  },

  // Point 5 : le retour du téléphone ferme ce qui est par-dessus, le plus haut d'abord.
  async retour(p, taille) {
    if (taille === "tel") {
      const ouvert = () => p.evaluate(() => [document.body.classList.contains("ax-ouvert"), S.vue, location.pathname].join()).catch(() => "partie");
      await neuve(p);
      const n = await p.evaluate(() => history.length);
      await ouvrir(p);
      await p.evaluate(() => history.back());
      await p.waitForTimeout(300);
      cas("sur la première page : le retour ferme Alix, la gestion reste", await ouvert() === "false,portefeuille,/gestion/", await ouvert());
      await ouvrir(p);
      await p.evaluate(() => history.back());
      await p.waitForTimeout(300);
      cas("…rouverte, de même", await ouvert() === "false,portefeuille,/gestion/", await ouvert());
      await ouvrir(p);
      await fermer(p);
      await p.evaluate((slug) => A.ouvrir(slug), BIEN_ESSAI.slug);
      await attendre(p, () => S.vue === "fiche");
      await p.evaluate(() => history.back());
      cas("…fermée autrement, une fiche ouverte : le retour revient au portefeuille", await attendre(p, () => S.vue === "portefeuille"));
      await Promise.all([p.waitForURL((u) => !/\/gestion\/$/.test(u.pathname), { timeout: 3000 }).catch(() => {}), p.evaluate(() => history.back()).catch(() => {})]);
      cas("…et le suivant quitte la gestion, sans pas perdu", !/\/gestion\/$/.test(new URL(p.url()).pathname), [p.url(), n]);
    }
    await neuve(p);
    await p.evaluate((slug) => A.ouvrir(slug), BIEN_ESSAI.slug);
    await attendre(p, () => S.vue === "fiche");
    await ouvrir(p);
    await p.goBack();
    if (taille === "tel") {
      cas("le retour ferme Alix, la fiche reste", await attendre(p, () => !document.body.classList.contains("ax-ouvert")) && await p.evaluate(() => S.vue) === "fiche", await p.evaluate(() => S.vue));
      await p.goBack();
      cas("…le retour suivant revient au portefeuille", await attendre(p, () => S.vue === "portefeuille"));
    } else cas("à l'ordinateur, Alix est à côté : le retour change de page, elle reste", await attendre(p, () => S.vue === "portefeuille" && document.body.classList.contains("ax-ouvert")));

    await neuve(p);
    await p.evaluate((slug) => A.ouvrir(slug), BIEN_ESSAI.slug);
    await ouvrir(p);
    await joindre(p);
    await ecrire(p, "Voici la vue");
    await filEst(p, ["G Voici la vue", "A Réponse à Voici la vue."]);
    await p.click(".ax-photo-btn");
    await p.waitForSelector(".ax-apercu");
    await p.goBack();
    cas("une photo ouverte en grand : le retour la ferme, Alix et la fiche restent", await attendre(p, () => !document.querySelector(".ax-apercu")) && await p.evaluate(() => S.vue === "fiche" && document.body.classList.contains("ax-ouvert")));
  },

  // Point 6 : « À traiter » replié.
  async bandeau(p) {
    const replie = () => p.evaluate(() => document.querySelector(".ax-taches-t").getAttribute("aria-expanded") + " " + document.querySelector(".ax-num-plus").textContent);
    await neuve(p, { rappels: [{ id: "r1", texte: "rappeler le notaire", etat: "envoye", quand: maintenant() }] });
    await ouvrir(p);
    await p.click(".ax-taches-t");
    await demande({ nom: "Paul Nouveau", telephone: "+41790000071" });
    await relireLignes(p);
    cas("replié, il le reste quand une demande arrive", await replie() === "false 2", await replie());
    porte.envoi = envoiPrepare();
    await relireLignes(p);
    cas("…un message préparé le rouvre : son texte se lit avant de partir", await replie() === "true 3" && await p.locator(".ax-tache-texte").isVisible(), await replie());
    await p.click(".ax-taches-t");
    await relireLignes(p);
    cas("…replié de nouveau, le même message ne le rouvre pas", await replie() === "false 3", await replie());
  },

  // Point 7 : « Réessayer » sous « Pas de réponse » relit le fil avant de renvoyer.
  async reessayer(p) {
    const sansReponse = "G Un [Pas de réponse, Réessayer]", toucher = () => p.locator("[data-ax-reessayer]").click(), textes = () => porte.recus.map((r) => r.texte).join();
    await neuve(p);
    await ouvrir(p);
    porte.perdre.add("POST /conversation");
    await ecrire(p, "Un");
    cas("la réponse se perd : « Pas de réponse » et « Réessayer »", await filEst(p, [sansReponse]));
    await toucher();
    cas("…déjà répondu : la réponse s'affiche, rien ne repart", await filEst(p, ["G Un", "A Réponse à Un."]) && textes() === "Un", textes());

    await neuve(p);
    await ouvrir(p);
    await joindre(p);
    porte.panne = { "POST /conversation": 503, "GET /conversation": 503 };
    await ecrire(p, "Un");
    await filEst(p, [sansReponse]);
    const lus = porte.lus.length;
    await toucher();
    cas("le fil ne se lit pas : la marque et « Réessayer » reviennent, rien ne part", await filEst(p, [sansReponse]) && porte.lus.slice(lus).some((x) => x.startsWith("GET /conversation")) && textes() === "" && await boutonEnvoi(p) === "Envoyer éteint", porte.lus.slice(lus));
    porte.panne = {};
    await toucher();
    cas("…jamais arrivé : il repart, avec sa photo", await filEst(p, ["G Un", "A Réponse à Un."]) && textes() === "Un" && porte.recus[0].pieces?.length === 1 && await p.locator(".ax-msg.greg .ax-photo-btn").count() === 1, porte.recus);

    const excuse = "Je n’ai pas pu traiter ta demande.", echoue = () => (porte.recus.length === 1 ? { echec: true, reponse: excuse } : { reponse: "Bien." });
    await neuve(p, { repondre: echoue });
    await ouvrir(p);
    await ecrire(p, "Un");
    await filEst(p, [sansReponse]);
    await relire(p);
    cas("Alix n'a pas pu : son excuse remplace « Pas de réponse », « Réessayer » reste", await filEst(p, ["G Un [Réessayer]", "A " + excuse]));
    await toucher();
    cas("…et renvoie le message", await filEst(p, ["G Un", "A " + excuse, "G Un", "A Bien."]) && textes() === "Un,Un", textes());
    await neuve(p, { repondre: echoue });
    await ouvrir(p);
    await ecrire(p, "Un");
    await filEst(p, [sansReponse]);
    await toucher();
    cas("…de même touché avant que le fil se relise", await filEst(p, ["G Un", "A " + excuse, "G Un", "A Bien."]) && textes() === "Un,Un", textes());
    await neuve(p, { repondre: echoue });
    await ouvrir(p);
    await ecrire(p, "Un");
    await filEst(p, [sansReponse]);
    await relireLignes(p);
    cas("…le panneau rouvert garde « Réessayer »", await filEst(p, ["G Un [Réessayer]", "A " + excuse]));
    await ecrire(p, "Deux");
    cas("…Greg écrit autre chose : « Réessayer » s'en va", await filEst(p, ["G Un", "A " + excuse, "G Deux", "A Bien."]));

    // Son tour attend le précédent avant de s'écrire au fil : la réponse du POST perdue, le fil ne porte pas encore le message.
    await neuve(p, { repondre: () => ({ long: true, reponse: "Fait.", etapes: [] }) });
    await ouvrir(p);
    porte.perdre.add("POST /conversation");
    await ecrire(p, "Un");
    await filEst(p, [sansReponse]);
    const sien = porte.fil.pop();
    await toucher();
    cas("son tour tourne, le fil ne le porte pas encore : les trois points, sans renvoyer", await filEst(p, ["G Un", "…"]) && textes() === "Un", [await fil(p), textes()]);
    await p.waitForTimeout(3500);
    cas("…relu, toujours sans renvoyer", textes() === "Un", textes());
    porte.fil.push(sien);
    [...porte.tours.values()][0].finir = true;
    cas("…puis sa réponse", await filEst(p, ["G Un", "A Fait."], 8000) && textes() === "Un", [await fil(p), textes()]);

    // Un mot de passe dicté : le noyau garde « [masqué] » à sa place.
    for (const garde of ["[masqué]", "Le mot de passe est [masqué] (villa)"]) {
      await neuve(p, { repondre: () => ({ reponse: "C’est noté." }) });
      await ouvrir(p);
      porte.perdre.add("POST /conversation");
      await ecrire(p, "Le mot de passe est Essai-1234 (villa)");
      await attendre(p, () => !!document.querySelector("[data-ax-reessayer]"));
      porte.fil.find((m) => m.de === "greg").texte = garde;
      await toucher();
      cas(`le message gardé « ${garde} » : reconnu, rien ne repart`, await filEst(p, ["G " + garde, "A C’est noté."]) && porte.recus.length === 1, [await fil(p), porte.recus.length]);
    }

    await neuve(p, { repondre: () => ({ muet: true }) });
    await ouvrir(p);
    await ecrire(p, "Un");
    await filEst(p, [sansReponse]);
    await toucher();
    cas("Alix y travaille encore : les trois points, sans renvoyer", await filEst(p, ["G Un", "…"]) && textes() === "Un");
    ecrireAuFil("alix", "Voilà.");
    cas("…puis sa réponse", await filEst(p, ["G Un", "A Voilà."], 8000) && textes() === "Un", textes());

    await neuve(p);
    await ouvrir(p);
    porte.panne["POST /conversation"] = 503;
    await ecrire(p, "Un");
    await filEst(p, [sansReponse]);
    porte.panne = {};
    const deux = retenir("POST /conversation");
    await ecrire(p, "Deux");
    await filEst(p, [sansReponse, "G Deux", "…"]);
    await toucher();
    cas("touché pendant qu'Alix répond à un autre : il attend son tour", await filEst(p, ["G Un", "G Deux", "…"]) && textes() === "Deux");
    deux();
    cas("…puis part, au bout du fil", await filEst(p, ["G Deux", "A Réponse à Deux.", "G Un", "A Réponse à Un."]) && textes() === "Deux,Un" && porte.pire === 1, textes());
  },

  // Point 8 : ce qu'on lit plus haut ne bouge pas.
  async place(p) {
    const parole = "Le mandat est signé, la visite a lieu jeudi à dix heures, le notaire garde les clés, et la copie de l’acte part ce soir avec les plans, les charges et le règlement de la copropriété.";
    await neuve(p, { fil: filPasse(30), repondre: () => ({ reponse: parole }) });
    await ouvrir(p);
    await attendre(p, () => document.querySelectorAll(".ax-fil-in > .ax-msg").length === 30);
    await monter(p, 700);
    let avant = await enVue(p);
    ecrireAuFil("greg", "Écrit depuis WhatsApp");
    ecrireAuFil("alix", "Reçu depuis WhatsApp, une phrase assez longue pour prendre au moins deux lignes dans le panneau.");
    await relire(p);
    await attendre(p, () => document.querySelectorAll(".ax-fil-in > .ax-msg").length === 32);
    cas("un message arrive pendant qu'on lit plus haut : rien ne bouge", await bouge(p, avant) <= 1, await bouge(p, avant));
    await monter(p, 0);
    ecrireAuFil("alix", "Un de plus, au bas du fil.");
    await relire(p);
    cas("…au bas du fil, il se montre", await attendre(p, () => { const m = [...document.querySelectorAll(".ax-fil-in > .ax-msg")].at(-1), f = document.querySelector(".ax-fil"); return m.textContent.includes("Un de plus") && m.getBoundingClientRect().bottom <= f.getBoundingClientRect().bottom && f.scrollTop === 0; }));

    await p.emulateMedia({ reducedMotion: "no-preference" });
    const un = retenir("POST /conversation");
    await ecrire(p, "Raconte");
    await p.waitForSelector(".ax-ecrit");
    await monter(p, 600);
    avant = await enVue(p);
    un();
    await attendre(p, () => !document.querySelector(".ax-ecrit"));
    let pire = 0;
    for (let i = 0; i < 40; i++) {
      pire = Math.max(pire, await bouge(p, avant));
      if (await p.evaluate((t) => [...document.querySelectorAll(".ax-msg.alix")].at(-1).querySelector(".ax-bulle").textContent === t && !document.querySelector(".ax-fil-in[aria-busy]"), parole)) break;
      await p.waitForTimeout(200);
    }
    cas("Alix écrit sa réponse pendant qu'on lit plus haut : rien ne bouge, du premier mot au dernier", pire <= 1, pire);
    await p.emulateMedia({ reducedMotion: "reduce" });

    await neuve(p, { fil: filPasse(70) });
    await ouvrir(p);
    await attendre(p, () => document.querySelectorAll(".ax-fil-in > .ax-msg").length === 30);
    await monter(p, 99999);
    await attendre(p, () => document.querySelectorAll(".ax-fil-in > .ax-msg").length === 60);
    await monter(p, await p.evaluate(() => { const f = document.querySelector(".ax-fil"); return (f.scrollHeight - f.clientHeight) * 0.8; }));
    avant = await enVue(p);
    await relireLignes(p);
    cas("le panneau rouvert revient au même endroit, dans les pages d'avant aussi", await bouge(p, avant) <= 1, [avant.texte, await bouge(p, avant)]);
    await fermer(p);
    ecrireAuFil("alix", "Écrit pendant que le panneau est fermé.");
    await relire(p);
    await attendre(p, () => document.getElementById("ax-bouton").classList.contains("ax-nonlu"));
    await ouvrir(p);
    cas("…un message nouveau l'ouvre au bas du fil", await attendre(p, () => document.querySelector(".ax-fil").scrollTop === 0 && [...document.querySelectorAll(".ax-msg")].at(-1).textContent.includes("Écrit pendant")));
  },

  // Point 9 : la question vient sous les boutons.
  async question(p) {
    await neuve(p);
    await relance(p, "Rita Relance", "+41790000072");
    await demande({ nom: "Aline Appel", telephone: "+41790000073" });
    await ouvrir(p);
    for (const [genre, nom, question] of [["r", "Rita", /^Relancée?\u00a0\?$/], ["d", "Aline", /^Visite fixée\u00a0\?$/]]) {
      const l = tache(p, genre), boutons = () => l.evaluate((t) => JSON.stringify([...t.querySelectorAll(".ax-tache-gestes .btn")].map((b) => { const r = b.getBoundingClientRect(); return [b.textContent, Math.round(r.x), Math.round(r.y)]; })));
      await l.locator(".ax-tache-l").click();
      const avant = await boutons();
      await l.getByRole("link", { name: /^Appeler/ }).click();
      const vue = await l.locator(".ax-tache-q").waitFor().then(() => true, () => false);
      const ecart = vue && await l.evaluate((t) => t.querySelector(".ax-tache-q").getBoundingClientRect().top - (t.querySelector(".ax-tache-gestes")?.getBoundingClientRect().bottom ?? 9999));
      cas(`${nom} : après « Appeler », les boutons restent à leur place, la question 16 px dessous`, vue && question.test(await l.locator(".ax-tache-qt").textContent()) && await boutons() === avant && Math.round(ecart) === 16, [avant, await boutons(), ecart]);
      await l.locator(".ax-tache-l").click();
    }
  },

  // Point 10 : la recherche remonte au-delà du fil chargé.
  async recherche(p) {
    const vus = () => p.evaluate(() => [...document.querySelectorAll(".ax-fil-in > .ax-msg:not([hidden]) .ax-bulle")].map((b) => b.textContent));
    const statut = () => p.evaluate(() => document.querySelector(".ax-fil-q [role=status]").textContent.replace(/\u00a0/g, " "));
    const vide = () => p.evaluate(() => [...document.querySelectorAll(".ax-fil-vide")].map((v) => v.textContent).join());
    await neuve(p, { fil: filPasse(95, { 3: "Le notaire Zbinden attend la procuration" }) });
    await ouvrir(p);
    await attendre(p, () => document.querySelectorAll(".ax-fil-in > .ax-msg").length === 30);
    await p.click("#ax-loupe");
    const lacher = retenir("GET /conversation");
    await p.fill("#ax-fil-q", "zbinden");
    await calme(p);
    cas("le mot cherché est plus haut que le fil chargé : trois points, sans « Aucun message »", await p.locator(".ax-fil .ax-ecrit").isVisible() && await vide() === "" && await statut() === "", [await vide(), await statut()]);
    lacher();
    cas("…trouvé trois pages plus haut", await attendre(p, () => document.querySelectorAll(".ax-fil-in > .ax-msg:not([hidden])").length === 1) && (await vus())[0] === "Le notaire Zbinden attend la procuration" && await attendre(p, () => document.querySelector(".ax-fil-q [role=status]").textContent.replace(/\u00a0/g, " ") === "1 message"), [await vus(), await statut()]);
    cas("…juste sous le champ", await p.evaluate(() => document.querySelector(".ax-fil-in > .ax-msg:not([hidden])").getBoundingClientRect().top - document.querySelector(".ax-fil-q").getBoundingClientRect().bottom) < 110);
    const avant = await enVue(p);
    await p.click("#ax-loupe");
    await calme(p);
    cas("la recherche fermée, le message trouvé reste en vue, à sa place", await bouge(p, avant) <= 1 && await p.evaluate(() => document.querySelectorAll(".ax-fil-in > .ax-msg:not([hidden])").length) === 95, await bouge(p, avant));
    await p.click("#ax-loupe");
    await p.fill("#ax-fil-q", "introuvable");
    cas("un mot nulle part : « Aucun message », une fois tout le fil lu", await attendre(p, () => [...document.querySelectorAll(".ax-fil-vide")].map((v) => v.textContent).join() === "Aucun message") && await statut() === "Aucun message");

    await neuve(p, { fil: filPasse(95) });
    await ouvrir(p);
    await attendre(p, () => document.querySelectorAll(".ax-fil-in > .ax-msg").length === 30);
    porte.panne["GET /conversation"] = 503;
    await p.click("#ax-loupe");
    await p.fill("#ax-fil-q", "zbinden");
    cas("une page ne se lit pas : « Pas de réponse »", await attendre(p, () => [...document.querySelectorAll(".ax-fil-vide")].map((v) => v.textContent).join() === "Pas de réponse"), await vide());
    await p.waitForTimeout(600);
    const lectures = porte.lus.filter((x) => x.startsWith("GET /conversation?avant")).length;
    cas("…sans la redemander en boucle", lectures === 1, lectures);
  },

  // Agrandir (24.12.2026) : toute la page blanche, le texte au centre ; tout ce qui montre la page rend sa taille au panneau.
  async agrandir(p, taille) {
    const grand = () => p.evaluate(() => document.body.classList.contains("ax-grand")), ouvert = () => p.evaluate(() => document.body.classList.contains("ax-ouvert"));
    const nom = () => p.evaluate(() => { const b = document.getElementById("ax-agrandir"); return b.title === b.getAttribute("aria-label") ? b.title : [b.title, b.getAttribute("aria-label")]; });
    const cadre = (sel) => p.evaluate((x) => { const r = document.querySelector(x).getBoundingClientRect(); return { g: Math.round(r.left), d: Math.round(r.right), l: Math.round(r.width) }; }, sel);
    const inerte = () => p.evaluate(() => document.getElementById("plan").inert), vue = () => p.evaluate(() => S.vue);
    await neuve(p, { fil: filPasse(40), repondre: () => ({ reponse: "Une villa.", liste: [BIEN_ESSAI.slug] }) });
    await ouvrir(p);
    await attendre(p, () => document.querySelectorAll(".ax-fil-in > .ax-msg").length === 30);
    if (taille === "tel") { cas("au téléphone, pas de bouton : Alix prend déjà l'écran", await p.locator("#ax-agrandir").isHidden()); return; }

    // Ce qu'on lit : au milieu du fil, puis au bas.
    const plan = await cadre("#plan");
    await monter(p, 900);
    let avant = await enVue(p);
    await p.click("#ax-agrandir");
    const pan = await cadre(".ax-panneau"), colonne = await cadre(".ax-ligne"), texte = await cadre(".ax-msg.alix .ax-bulle");
    cas("« Agrandir » : Alix couvre la page blanche, le menu reste", await grand() && pan.g === plan.g && pan.d === 1424 && await p.locator("#nav").isVisible(), [plan, pan]);
    cas("…le champ au centre, 640 px ; le texte plus large que 320", colonne.l === 640 && Math.abs(colonne.g + colonne.d - pan.g - pan.d) <= 2 && texte.l > 360 && texte.l <= 520, [colonne, texte]);
    cas("…le fil sur la même colonne que le champ", Math.abs((await cadre(".ax-fil-in")).g - colonne.g) <= 1, [await cadre(".ax-fil-in"), colonne]);
    cas("…le bouton dit « Réduire » et garde le focus, la page dessous ne se lit plus", await nom() === "Réduire" && await inerte() && await p.evaluate(() => document.activeElement.id === "ax-agrandir"), await nom());
    cas("…ce qu'on lisait n'a pas bougé", await bouge(p, avant) <= 1, await bouge(p, avant));
    avant = await enVue(p);
    await p.click("#ax-agrandir");
    cas("« Réduire » : 400 px, la page à côté, à sa place", !await grand() && (await cadre(".ax-panneau")).l === 400 && !await inerte() && await nom() === "Agrandir" && await bouge(p, avant) <= 1 && JSON.stringify(await cadre("#plan")) === JSON.stringify(plan), [await nom(), await bouge(p, avant)]);

    // Échap, le retour, le menu.
    await p.click("#ax-agrandir");
    await p.focus("#ax-champ");
    await p.keyboard.press("Escape");
    cas("Échap réduit, le curseur reste dans le champ", !await grand() && await ouvert() && await p.evaluate(() => document.activeElement.id === "ax-champ"));
    await p.keyboard.press("Escape");
    cas("…Échap encore ferme Alix", !await ouvert());
    await p.evaluate((slug) => A.ouvrir(slug), BIEN_ESSAI.slug);
    await attendre(p, () => S.vue === "fiche");
    await ouvrir(p);
    cas("rouverte, elle revient à 400 px", !await grand() && (await cadre(".ax-panneau")).l === 400);
    await p.click("#ax-agrandir");
    await p.goBack();
    cas("le retour du navigateur réduit, la fiche reste", await attendre(p, () => !document.body.classList.contains("ax-grand")) && await vue() === "fiche" && await ouvert(), await vue());
    await p.click("#ax-agrandir");
    await p.click('#nav [data-v="notes"]');
    cas("le menu ouvre son écran, Alix à côté", await attendre(p, () => S.vue === "notes") && !await grand() && await ouvert() && !await inerte());

    // Une carte d'Alix ouvre sa fiche à côté.
    await p.click("#ax-agrandir");
    await ecrire(p, "Montre-moi une villa");
    await p.locator(".ax-liste .ax-carte").first().click();
    cas("la carte d'un bien ouvre sa fiche, Alix à côté", await attendre(p, () => S.vue === "fiche") && !await grand() && await ouvert());

    // La recherche.
    await p.click("#ax-loupe");
    cas("à 400 px, la recherche prend la place du bouton", await p.locator("#ax-agrandir").isHidden());
    await p.click("#ax-loupe");
    await p.click("#ax-agrandir");
    await p.click("#ax-loupe");
    const q = await cadre(".ax-fil-q"), b = await cadre("#ax-agrandir");
    cas("agrandie, la recherche est au-dessus du fil, sans toucher le bouton", q.g === colonne.g && q.d <= b.g - 16, [q, b]);
    await p.click("#ax-agrandir");
    cas("…réduite pendant la recherche, le curseur va dans la recherche", await p.evaluate(() => document.activeElement.id === "ax-fil-q") && await p.locator("#ax-agrandir").isHidden());
    await p.keyboard.press("Escape");

    // La tablette : tout l'écran au-dessus de la barre du bas, qui réduit elle aussi.
    await p.setViewportSize({ width: 834, height: 1112 });
    await p.click("#ax-agrandir");
    const t = await cadre(".ax-panneau"), barre = await p.evaluate(() => { const r = document.querySelector(".ax-panneau").getBoundingClientRect(), s = document.getElementById("bas").getBoundingClientRect(); return Math.abs(r.bottom - s.top) <= 1; });
    cas("tablette : Alix prend l'écran au-dessus de la barre du bas", t.g === 0 && t.l === 834 && barre, [t, barre]);
    await p.locator("#bas [data-a]").first().click();
    cas("…la barre du bas la réduit", await attendre(p, () => !document.body.classList.contains("ax-grand")) && await ouvert());
    await p.click("#ax-agrandir");
    await p.setViewportSize({ width: 390, height: 844 });
    cas("…l'écran devient étroit : la taille normale", await attendre(p, () => !document.body.classList.contains("ax-grand")));
    await p.setViewportSize(TAILLES.ordi.viewport);
  },

  // Notes à côté d'Alix (Julien, 24.12.2026) : à trois colonnes, la note n'avait plus que 65 px sur un écran de 1280.
  async notes(p, taille) {
    if (taille === "tel") return;
    await neuve(p, { fil: filPasse(4) });
    D1.sqlite.exec("INSERT OR IGNORE INTO notes_sequence VALUES (1, 0)");
    const api = (c, corps) => p.evaluate(async ([c, corps]) => (await fetch("/api/gestion" + c, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })).json(), [c, corps]);
    const ids = [];
    for (let i = 0; i < 6; i++) ids.push((await api("/notes", { texte: `Note ${i}\nSon texte.` })).note.id);
    for (let i = 0; i < 3; i++) await api("/notes/groupes", { notes: ids.slice(i * 2, i * 2 + 2), nom: `Groupe au nom assez long ${i}` });
    await api("/notes", { texte: "Un titre long qui prend deux lignes quand la note se resserre\nLa famille vient samedi à 14 h, avec son architecte." });
    await recharger(p);
    await p.click('#nav [data-v="notes"]');
    await p.waitForSelector("#n-note .n-lecture");
    const lire = () => p.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { g: Math.round(b.left), d: Math.round(b.right), h: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.width) }; };
      const o = document.querySelector(".n-barre-n");
      return { nav: r("#n-nav"), liste: r(".n-col-liste"), note: r("#n-note"), texte: r("#n-note .n-lecture"), boite: r("#n-boite"), outils: o.scrollWidth <= o.clientWidth };
    });
    const colonnes = (m) => m.nav.d <= m.liste.g + 1 && m.liste.d <= m.note.g + 1, rangee = (m) => m.nav.b <= m.liste.h + 1 && m.nav.b <= m.note.h + 1;
    /** Le titre entier : sa hauteur est celle de ses lignes. */
    const titreEntier = () => p.evaluate(() => { const t = document.getElementById("n-titre"), h = t.clientHeight, s = t.style.height; t.style.height = "auto"; const v = t.scrollHeight; t.style.height = s; return h === v; });
    cas("sans Alix, trois colonnes", colonnes(await lire()), await lire());
    await ouvrir(p);
    for (const [l, mini] of [[1100, 300], [1199, 300], [1200, 230], [1280, 280], [1440, 380], [1719, 560], [1720, 320], [1920, 500]]) {
      await p.setViewportSize({ width: l, height: 800 });
      await calme(p);
      const m = await lire();
      cas(`${l} px, Alix ouverte : au moins ${mini} px pour le texte, les outils entiers`, m.texte.l >= mini && m.outils && m.note.d <= m.boite.d && m.note.b <= m.boite.b, m);
      cas(l < 1720 ? "…les dossiers en rangée au-dessus" : "…trois colonnes, la place y est", l < 1720 ? rangee(m) : colonnes(m), m);
      if (l < 1720) cas(l < 1200 ? "…la liste au-dessus de la note" : "…la liste à gauche de la note", l < 1200 ? m.liste.b <= m.note.h + 1 : m.liste.d <= m.note.g + 1, m);
    }

    // La rangée sert comme la colonne : un groupe s'ouvre, ses options aussi, et le dossier lu reste en vue.
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.locator('#n-nav .n-grow [data-a="n-dossier"]').last().click();
    cas("un groupe s'ouvre depuis la rangée", await attendre(p, () => document.querySelectorAll("#n-liste .n-ln").length === 2));
    await p.locator("#n-nav .n-grow").last().hover();
    await p.locator('#n-nav [data-a="n-g-menu"]').last().click();
    cas("…son menu tient dans la boîte", await p.evaluate(() => { const m = document.querySelector(".n-g-pop").getBoundingClientRect(), b = document.getElementById("n-boite").getBoundingClientRect(); return m.left >= b.left && m.right <= b.right && m.bottom <= b.bottom; }));
    await p.keyboard.press("Escape");
    await fermer(p);
    await calme(p);
    cas("Alix fermée, les trois colonnes reviennent", colonnes(await lire()), await lire());
    await ouvrir(p);
    cas("…rouverte, le dossier lu est en vue dans la rangée", await attendre(p, () => { const o = document.querySelector("#n-nav .on")?.getBoundingClientRect(), n = document.getElementById("n-nav").getBoundingClientRect(); return !!o && o.left >= n.left && o.right <= n.right - 30; }));

    // Le titre garde toutes ses lignes, avec le mouvement du panneau.
    await p.click('#n-nav [data-v="tout"]');
    await p.locator("#n-liste .n-ln").first().click();
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await p.waitForTimeout(100);
    cas("le titre est entier à côté d'Alix", await titreEntier());
    await fermer(p);
    await p.waitForTimeout(600);
    cas("…et une fois Alix fermée", await titreEntier());
    await p.emulateMedia({ reducedMotion: "reduce" });
    await p.setViewportSize(TAILLES.ordi.viewport);
  },

  // Point 11 : ce qui manque dans les lignes.
  async lignes(p) {
    const quoi = (genre) => tache(p, genre).locator(".ax-tache-quoi"), clair = async (l) => (await l.textContent()).replace(/\u00a0/g, " ");
    const entiere = (l) => l.evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight + 1);
    const titre = await p.evaluate((slug) => bienDe(slug).titre, BIEN_ESSAI.slug);
    const note = "Rappeler Nadia Exemple-Particulier jeudi matin pour la visite de la villa de Cologny, elle vient avec son architecte et demande les plans du sous-sol";
    await neuve(p, { fil: [{ id: "n1", de: "greg", genre: "texte", texte: note, quand: maintenant() }, { id: "n2", de: "alix", genre: "texte", texte: "Je le mets dans les notes ?", quand: maintenant() }] });
    await demande({ nom: "Aline Appel", telephone: "+41790000073", jours: 1 });
    modifierAnnonce(BIEN_ESSAI.slug, (a) => { a.fiche = { langueTexte: "fr" }; });
    await ouvrir(p);
    await tache(p, "d").waitFor();
    cas("un appel dit le jour et le bien", await clair(quoi("d")) === `Attend un appel, hier, ${titre}`, await clair(quoi("d")));
    cas("…sur une ligne, en 44 px", Math.round((await tache(p, "d").boundingBox()).height) === 44);
    await tache(p, "d").locator(".ax-tache-l").click();
    cas("…entier une fois la ligne ouverte", await entiere(quoi("d")));
    cas("la note proposée se lit en entier avant d'être acceptée", await clair(quoi("q")) === note && await entiere(quoi("q")), await clair(quoi("q")));
    await tache(p, "d").locator(".ax-tache-l").click();
    await tache(p, "f").locator(".ax-tache-l").click();
    await tache(p, "f").getByRole("button", { name: /^Fiche PDF/ }).click();
    cas("« Fiche PDF » ouvre le brouillon", await attendre(p, (slug) => S.vue === "fiches" && window.FICHES.ed?.slug === slug, BIEN_ESSAI.slug), await p.evaluate(() => [S.vue, window.FICHES?.ed?.slug]));
  },

  // Point 12 : la première lecture du fil peut durer une à deux minutes.
  async premiere(p) {
    await neuve(p, { fil: filPasse(4) });
    // La relecture du chargement passe d'abord : c'est la lecture de l'ouverture qu'on retient.
    for (let i = 0; i < 100 && !porte.lus.some((x) => x.startsWith("GET /conversation")); i++) await p.waitForTimeout(20);
    await calme(p);
    const lacher = retenir("GET /conversation");
    await p.click("#ax-bouton");
    cas("la première lecture dure : trois points, sans « Aucun message »", await attendre(p, () => { const e = document.querySelector(".ax-fil .ax-ecrit"); return !!e && e.getClientRects().length > 0; }, null, 1500) && await p.locator(".ax-fil").textContent() === "", await p.locator(".ax-fil").textContent());
    lacher();
    cas("…puis le fil", await filEst(p, porte.fil.map((m) => (m.de === "greg" ? "G " : "A ") + m.texte)) && await p.locator(".ax-ecrit").count() === 0);
    await neuve(p);
    await ouvrir(p);
    cas("un fil vide dit toujours « Aucun message »", await p.locator(".ax-fil").textContent() === "Aucun message" && await p.locator(".ax-ecrit").count() === 0);
  },

  // Décision 1 : l'étoile s'allume pour ce qui est arrivé depuis la dernière ouverture.
  async etoile(p) {
    const glace = () => p.evaluate(() => { const t = document.body.appendChild(document.createElement("i")); t.style.background = "var(--glace)"; const c = getComputedStyle(t).backgroundColor; t.remove(); return getComputedStyle(document.getElementById("ax-bouton")).backgroundColor === c; });
    const allumee = () => attendre(p, () => document.getElementById("ax-bouton").classList.contains("ax-nonlu"), null, 2000);
    const lue = async () => { await p.waitForTimeout(500); return etoile(p); };
    await neuve(p);
    await demande({ nom: "Éva Premier", telephone: "+41790000074" });
    await recharger(p);
    cas("une ligne jamais vue : l'étoile en bleu", await allumee() && await glace(), await etoile(p));
    await ouvrir(p);
    await tache(p, "d").waitFor();
    await fermer(p);
    cas("…vue, elle s'éteint ; la ligne reste à traiter", await lue() === "Alix" && (await lignes(p)).some((l) => l.id.startsWith("d-")), await etoile(p));
    await recharger(p);
    cas("…et le reste à la page suivante", await lue() === "Alix", await etoile(p));
    await demande({ nom: "Éva Second", telephone: "+41790000075" });
    await recharger(p);
    cas("une ligne nouvelle la rallume", await allumee());
    cas("ce qui est gardé ne porte aucun nom ni numéro", !/Premier|Second|7900000/.test(await p.evaluate(() => JSON.stringify(localStorage))));
  },

  // Point 13 : les types de biens se lisent en entier à côté du panneau.
  async onglets(p) {
    if (p.taille !== "ordi") return;
    await neuve(p);
    await ouvrir(p);
    for (const [largeur, rangs] of [[1440, 1], [1280, 2]]) {
      await p.setViewportSize({ width: largeur, height: 900 });
      await p.waitForTimeout(400);
      const m = await p.evaluate(() => {
        const z = document.querySelector(".ligne-onglets .onglets"), r = z.getBoundingClientRect(), v = document.querySelector(".ligne-onglets .vues").getBoundingClientRect();
        const b = [...z.children].map((e) => ({ nom: e.textContent, r: e.getBoundingClientRect() }));
        return { coupes: b.filter((x) => x.r.left < r.left - 1 || x.r.right > r.right + 1 || x.r.top < r.top - 1 || x.r.bottom > r.bottom + 1).map((x) => x.nom), rangs: new Set(b.map((x) => Math.round(x.r.top))).size,
          libre: Math.round(v.left - Math.max(...b.filter((x) => x.r.bottom > v.top && x.r.top < v.bottom).map((x) => x.r.right))), noms: b.length };
      });
      cas(`${largeur} px, panneau ouvert : chaque type de bien en entier, sur ${rangs === 1 ? "une ligne" : "deux lignes au plus"}, à 16 px au moins de « Grille »`, m.noms >= 5 && !m.coupes.length && m.rangs <= rangs && m.libre >= 16, m);
    }
    await p.setViewportSize(TAILLES.ordi.viewport);
  },

  // Point 14 : « Voir les N » amène la première ligne neuve en vue ; ce qui dépasse se fond.
  async plus(p) {
    await neuve(p, { envoi: envoiPrepare({ texte: Array.from({ length: 16 }, (_, i) => `Ligne ${i + 1} du message, assez longue pour prendre toute la largeur.`).join("\n") }) });
    for (let i = 0; i < 6; i++) await demande({ nom: `Appel ${"ABCDEF"[i]}`, telephone: `+4179000008${i}` });
    await ouvrir(p);
    const plus = p.locator(".ax-taches-plus");
    await plus.waitFor();
    const place = (n) => p.evaluate((i) => { const z = document.querySelector(".ax-taches-l").getBoundingClientRect(), r = document.querySelectorAll(".ax-taches-l > .ax-tache")[i].getBoundingClientRect(); return [Math.round(r.top - z.top), Math.round(z.bottom - r.bottom)]; }, n);
    const fondus = () => p.evaluate(() => { const z = document.querySelector(".ax-taches-l"), m = getComputedStyle(z).maskImage || getComputedStyle(z).webkitMaskImage; return ["haut", "bas"].filter((c) => z.classList.contains("ax-plus-" + c)).join() + (m && m !== "none" ? " fondu" : ""); });
    await calme(p);
    cas("une ligne continue sous le bord : le bas de la liste se fond, pas le haut", await fondus() === "bas fondu", await fondus());
    await plus.click();
    await calme(p);
    const [haut, bas] = await place(3);
    cas("« Voir les 7 » : la première ligne neuve est en vue, hors des fondus", await plus.textContent() === "Voir moins" && haut >= 20 && bas >= 20, [haut, bas, await plus.textContent()]);
    cas("…et le haut de la liste se fond aussi", (await fondus()).startsWith("haut"), await fondus());
    cas("…le curseur reste sur « Voir moins »", await p.evaluate(() => document.activeElement.classList.contains("ax-taches-plus")));
    await p.evaluate(() => { const z = document.querySelector(".ax-taches-l"); z.scrollTop = z.scrollHeight; });
    await calme(p);
    cas("tout en bas, plus rien dessous : le bas ne se fond plus", await fondus() === "haut fondu", await fondus());
    await plus.click();
    await calme(p);
    cas("« Voir moins » revient en haut de la liste", await p.evaluate(() => document.querySelector(".ax-taches-l").scrollTop) === 0 && await fondus() === "bas fondu", await fondus());

    await neuve(p);
    for (let i = 0; i < 2; i++) await demande({ nom: `Appel ${"AB"[i]}`, telephone: `+4179000008${i}` });
    await ouvrir(p);
    await tache(p, "d").nth(1).waitFor();
    cas("une liste qui tient en entier n'a aucun fondu", await fondus() === "", await fondus());
  },

  // Point 15 : la fiche d'un bien à côté du panneau, ses boutons sur une seule ligne.
  async fiche(p) {
    if (p.taille !== "ordi") return;
    await neuve(p);
    await ouvrir(p);
    const mesure = () => p.evaluate(() => {
      // Au dixième de pixel : les points de suspension arrivent dès que le texte dépasse, avant que scrollWidth le voie.
      const coupe = (e) => { const t = document.createRange(), s = getComputedStyle(e); t.selectNodeContents(e); return t.getBoundingClientRect().width > e.getBoundingClientRect().width - ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce((n, c) => n + parseFloat(s[c]), 0) + 0.05; };
      const h = document.querySelector(".f-haut"), r = h.getBoundingClientRect(), vus = [...h.children].filter((e) => !e.matches(".espace, .saut") && e.getClientRects().length);
      const b = vus.map((e) => e.getBoundingClientRect()).sort((x, y) => x.left - y.left), milieux = b.map((x) => x.top + x.height / 2);
      return { ligne: Math.max(...milieux) - Math.min(...milieux) <= 2, tient: b.every((x) => x.left >= r.left - 1 && x.right <= r.right + 1), ecart: Math.round(Math.min(...b.slice(1).map((x, i) => x.left - b[i].right))),
        retour: h.querySelector(".retour").textContent, coupe: coupe(h.querySelector(".retour")), quoi: vus.map((e) => e.className.split(" ").at(-1)).join(), effacer: [...h.querySelectorAll("#f-visi option")].some((o) => o.value === "effacer"), haut: Math.round(r.height) };
    });
    for (const largeur of [1440, 1280, 1100, 1024, 820]) {
      await p.setViewportSize({ width: largeur, height: 900 });
      await p.evaluate((slug) => { S.site = "tous"; A.ouvrir(slug); }, BIEN_ESSAI.slug);
      await attendre(p, () => S.vue === "fiche" && document.querySelector(".f-haut"));
      await p.waitForTimeout(400);
      const m = await mesure();
      cas(`${largeur} px, panneau ouvert : le retour, la visibilité et PDF sur une ligne, « Effacer » dans la liste`, m.ligne && m.tient && m.ecart >= 16 && m.quoi === "retour,btn-pdf,visi-tel" && m.effacer && m.retour === "← Portefeuille" && !m.coupe, m);
      const bord = await p.evaluate(() => Math.round(document.querySelector(".f-photo").getBoundingClientRect().right - document.querySelector(".barre input").getBoundingClientRect().right));
      if (largeur < 1100) cas(`${largeur} px : la recherche va jusqu'au bord de la photo`, Math.abs(bord) <= 1, bord);
    }
    await p.evaluate(() => { document.querySelector(".f-haut .retour").textContent = "← Alexandra de Montmollin-Exemple et Associés"; });
    const long = await mesure();
    cas("820 px, un nom trop long pour la ligne : il se coupe par des points, la ligne reste une", long.ligne && long.tient && long.coupe && long.ecart >= 16 && await p.evaluate(() => getComputedStyle(document.querySelector(".f-haut .retour")).textOverflow) === "ellipsis", long);
    await p.setViewportSize(TAILLES.ordi.viewport);
    await fermer(p);
    await p.waitForTimeout(400);
    const m = await mesure();
    cas("panneau fermé, la fiche garde ses quatre boutons de visibilité et « Effacer »", m.quoi === "retour,choix-groupe,btn-pdf,effacer" && m.ligne, m);
  },

  // Point 16 : en sombre, chaque couleur tient son rôle.
  async sombre(p) {
    const envoyer = () => p.evaluate(() => { const c = getComputedStyle(document.querySelector(".ax-envoyer")); return [c.backgroundColor, c.color].join(); });
    const role = (fond, encre) => p.evaluate(([f, e]) => { const t = document.body.appendChild(document.createElement("i")); t.style.cssText = `background:var(${f});color:var(${e});transition:none`; const c = getComputedStyle(t), r = [c.backgroundColor, c.color].join(); t.remove(); return r; }, [fond, encre]);
    /** Le contraste d'un texte (ou, sans texte, d'un fond) avec ce qui est peint dessous. */
    const contraste = (l, quoi) => l.evaluate((e, q) => {
      const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const peindre = (couleurs) => { x.clearRect(0, 0, 1, 1); for (const c of couleurs) { x.fillStyle = c; x.fillRect(0, 0, 1, 1); } return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const clarte = (rgb) => { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const fonds = (el) => { const l = []; for (let n = el; n; n = n.parentElement) l.unshift(getComputedStyle(n).backgroundColor); return l; };
      const dessous = fonds(q === "fond" ? e.parentElement : e), dessus = [...dessous, q === "fond" ? getComputedStyle(e).backgroundColor : getComputedStyle(e).color];
      const [a, b] = [clarte(peindre(dessus)), clarte(peindre(dessous))].sort((m, n) => n - m);
      return Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100;
    }, quoi);
    const slugs = gh.donnees().annonces.filter((a) => a.statut === "enligne" || a.affichee !== false).slice(0, 6).map((a) => a.slug);
    for (const mode of ["clair", "sombre"]) {
      await neuve(p, { repondre: (c) => (c.texte === "Compose" ? { long: true, reponse: "La fiche est prête.", etapes: [{ code: "texte", n: 0 }] } : { reponse: "Voici les biens.", liste: slugs }) });
      await p.evaluate((m) => localStorage.setItem("fsp-apparence", JSON.stringify({ mode: m, teinte: "bleu" })), mode);
      await recharger(p);
      await ouvrir(p);
      await p.fill("#ax-champ", "Montre");
      await p.waitForTimeout(400);
      cas(`${mode} : « Envoyer » a la couleur des boutons d'action`, await envoyer() === await role("--btn", "--btn-encre"), [await envoyer(), await role("--btn", "--btn-encre")]);
      await ecrire(p, "Montre");
      const voir = p.locator(".ax-voir");
      await voir.waitFor();
      if (p.taille === "ordi") {
        const carte = p.locator(".ax-liste .ax-carte").first();
        await carte.hover();
        await p.waitForTimeout(300);
        const c = await contraste(carte.locator(".ax-carte-s"));
        cas(`${mode} : une carte survolée, sa commune et sa référence se lisent (4,5 au moins)`, c >= 4.5, c);
        await voir.hover();
        await p.waitForTimeout(300);
        const v = await contraste(voir, "fond");
        cas(`${mode} : « Voir les N » survolé a un fond qui se voit`, v >= 1.1, v);
        await p.mouse.move(5, 5);
      }
      await ecrire(p, "Compose");
      const barre = p.locator(".ax-compose .ax-carte-t");
      await barre.waitFor();
      const b = await contraste(barre, "fond");
      cas(`${mode} : la barre de la fiche qui se compose se voit`, b >= 1.2, b);
    }
  },

  // Point 17 : au doigt, « Oui » et « Non » à 16 px au moins du bouton qui ferme Alix.
  async doigt(p) {
    await neuve(p, { fil: [{ id: "n1", de: "greg", genre: "texte", texte: "Rappeler le notaire jeudi", quand: maintenant() }, { id: "n2", de: "alix", genre: "texte", texte: "Je le mets dans les notes ?", quand: maintenant() }] });
    await ouvrir(p);
    await tache(p, "q").waitFor();
    await p.waitForTimeout(500);
    const m = await p.evaluate(() => {
      const hauts = [...document.querySelectorAll('.ax-taches [data-ax-tache^="q-"] .btn')].map((b) => b.getBoundingClientRect().top), bas = [document.getElementById("ax-bouton"), document.getElementById("ax-loupe")].map((b) => b.getBoundingClientRect().bottom);
      return Math.round(Math.min(...hauts) - Math.max(...bas));
    });
    cas("« Oui » et « Non » en tête de « À traiter » : 16 px au moins sous la loupe et le bouton d'Alix", m >= 16, m);
  },

  // Point 18 : un montant ne se coupe pas entre deux lignes.
  async insecable(p) {
    const dit = "La villa est à CHF 7’900’000, la maison à 3 500 000 CHF et le terrain à 9 millions pour 1 200 m². Je vous envoie les trois ?";
    await neuve(p, { repondre: () => ({ reponse: dit }) });
    await ouvrir(p);
    await ecrire(p, "Quels prix ?");
    await filEst(p, ["G Quels prix ?", "A " + dit]);
    const brut = () => p.evaluate(() => [...document.querySelectorAll(".ax-msg.alix .ax-bulle")].at(-1).textContent);
    const entier = (t) => ["CHF_7’900’000", "3_500_000_CHF", "9_millions", "1_200_m²", "trois_?"].filter((x) => !t.includes(x.replace(/_/g, "\u00a0")));
    cas("une réponse garde ses montants et son point d'interrogation d'un seul tenant", !entier(await brut()).length, entier(await brut()));
    await recharger(p);
    await ouvrir(p);
    await filEst(p, ["G Quels prix ?", "A " + dit]);
    cas("…relue aussi", !entier(await brut()).length, entier(await brut()));
    await p.click("#ax-loupe");
    await p.fill("#ax-fil-q", "3 500 000 chf");
    cas("…et se trouve avec des espaces ordinaires", await attendre(p, () => document.querySelectorAll(".ax-fil-in > .ax-msg:not([hidden])").length === 1 && !!document.querySelector(".ax-trouve")));
  },

  // Point 19 : une carte qui choisit ne ressemble pas à une carte qui ouvre ; un rappel a sa cloche.
  async cartes(p) {
    const slugs = gh.donnees().annonces.slice(0, 2).map((a) => a.slug);
    const chevrons = () => p.evaluate(() => [...document.querySelectorAll(".ax-liste .ax-carte")].map((c) => (c.hasAttribute("data-ax-choix") ? "choisit" : "ouvre") + (c.querySelector(".ax-chev svg") ? " chevron" : "")));
    await neuve(p, { repondre: (c) => (c.bien ? { reponse: "C’est noté." } : { reponse: "Lequel ?", liste: slugs }) });
    await ouvrir(p);
    await ecrire(p, "Envoie la fiche");
    await p.locator(".ax-liste .ax-carte").nth(1).waitFor();
    cas("sous « Lequel ? », deux cartes à choisir, sans chevron", JSON.stringify(await chevrons()) === '["choisit","choisit"]', await chevrons());
    await p.locator(".ax-liste .ax-carte").first().click();
    cas("…le bien choisi, les cartes ouvrent leur fiche et portent le chevron", await attendre(p, () => [...document.querySelectorAll(".ax-liste .ax-carte")].every((c) => c.hasAttribute("data-ax-bien") && c.querySelector(".ax-chev svg"))), await chevrons());

    await neuve(p, { rappels: [{ id: "r1", texte: "rappeler le notaire", etat: "envoye", quand: maintenant() }],
      journal: [{ personne: "+41790000077", nom: null, role: "visiteur", dernier: Math.floor(Date.now() / 1000) - 60, messages: 2, extraits: [{ sens: "recu", texte: "Bonjour", quand: Math.floor(Date.now() / 1000) - 60 }] }] });
    await ouvrir(p);
    await tache(p, "p").waitFor();
    await tache(p, "v").waitFor();
    const dessin = (g) => tache(p, g).locator(".ax-tache-ini svg").first().innerHTML();
    const cloche = await p.evaluate(() => { const d = document.createElement("div"); d.innerHTML = fa("bell", 16); return d.firstElementChild.innerHTML; });
    cas("un rappel a la cloche, un visiteur garde sa bulle", await dessin("p") === cloche && await dessin("v") !== cloche);
  },

  // Point 20 : une erreur s'écrit au-dessus du champ, qui reste sous le doigt.
  async refus(p) {
    await neuve(p, { fil: filPasse(6) });
    await ouvrir(p);
    const haut = () => p.evaluate(() => Math.round(document.querySelector(".ax-ligne").getBoundingClientRect().top));
    const avant = await haut();
    await p.setInputFiles('[data-ax-fichier="document"]', { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("essai") });
    await p.waitForSelector(".ax-depot-err:not([hidden])");
    await calme(p);
    const ecart = await p.evaluate(() => Math.round(document.querySelector(".ax-ligne").getBoundingClientRect().top - document.querySelector(".ax-depot-err").getBoundingClientRect().bottom));
    cas("un fichier refusé : l'erreur au-dessus du champ, à 16 px, et le champ n'a pas bougé", await haut() === avant && ecart === 16, [avant, await haut(), ecart]);
  },

  // Point 21 : l'étoile a un nom ; le survol n'appartient qu'à la souris.
  async survol(p) {
    await neuve(p, { rappels: [{ id: "r1", texte: "rappeler le notaire", etat: "envoye", quand: maintenant() }] });
    const fond = (s) => p.evaluate((x) => getComputedStyle(document.querySelector(x)).backgroundColor, s), souris = p.taille === "ordi";
    const nom = () => p.getAttribute("#ax-bouton", "title");
    // Le nom se pose au premier dessin du panneau, un instant après l'étoile.
    const nomme = (n) => attendre(p, (x) => document.getElementById("ax-bouton").title === x, n);
    cas("l'étoile dit « Alix »", await nomme("Alix"), await nom());
    await ouvrir(p);
    cas("…« Fermer » une fois ouverte", await nomme("Fermer"), await nom());
    await tache(p, "p").waitFor();
    for (const [quoi, sel] of [["la coche d'un rappel", ".ax-tache-ok"], ["l'étoile", "#ax-bouton"]]) {
      if (sel === "#ax-bouton") await fermer(p);
      await p.mouse.move(5, 500);
      await p.waitForTimeout(400);
      const avant = await fond(sel);
      await p.hover(sel);
      await p.waitForTimeout(400);
      cas(souris ? `${quoi} change de fond sous la souris` : `${quoi} ne garde pas de fond après un toucher`, (await fond(sel) !== avant) === souris, [avant, await fond(sel)]);
    }
  },
};

// ─── Le déroulé ──────────────────────────────────────────────────
const voulues = process.env.SECTIONS ? process.env.SECTIONS.split(",") : Object.keys(SECTIONS);
const tailles = process.env.TAILLES ? process.env.TAILLES.split(",") : Object.keys(TAILLES);
try {
  for (const taille of tailles) {
    const p = await connecter(taille);
    for (const nom of voulues) {
      titre = `${nom}, ${taille}`;
      console.log(titre);
      const t = Date.now();
      try { await SECTIONS[nom](p, taille); } catch (e) { cas("la section va jusqu'au bout", false, e.message.split("\n").slice(0, 3).join(" ")); }
      if (process.env.DUREES) console.log(`   ${((Date.now() - t) / 1000).toFixed(1)} s`);
    }
    await p.context().close();
  }
  titre = "tout";
  cas("aucune erreur de script dans la page", erreurs.length === 0, erreurs);
} finally {
  await navigateur.close();
  serveur.close();
}
console.log(`\n${reussis} réussis, ${echecs.length} échoué(s)${echecs.length ? " :\n - " + echecs.join("\n - ") : ""}`);
process.exit(echecs.length ? 1 : 0);
