// La dictée en direct dans l'espace Notes (étape 6, toile « Notes, la dictée »), dans un vrai navigateur (Playwright,
// Chromium) contre les vraies routes de la gestion (gestion/dictee.mjs, gestion/notes.mjs). Le micro est le faux micro
// de Chromium (un son de test, capté par app/dictee-capteur.js) ; le socle MEGGA et le service de transcription sont
// simulés : la porte rend une session et remet au propre, un faux WebSocket dans la page reçoit l'audio et rend le
// texte que l'essai lui dicte. Au bureau (1440 px) et sur un iPhone simulé (390 px, écran tactile) : le micro dans la
// barre, l'écoute et son minuteur, le texte en direct au curseur, la mise au propre, « Annuler », l'échec et le choix
// (rien d'enregistré avant), le relais de session, le micro refusé, la coupure, 429, le service sans réponse,
// l'arrière-plan de l'iPhone, la note fermée puis rouverte pendant la mise au propre, une autre note écrite pendant ce
// temps, et les marges.
//
// node tests/gestion-dictee-navigateur.test.mjs ; CAPTURES=<dossier> garde les captures.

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
const { fauxD1, fauxGithub, fauxR2, fauxGemini } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const HOTE = "https://gestion.fourseasonsproperties.ch";
const EMAIL = "essai@dictee.test";
const MDP = "mot-de-passe-du-parcours";
const gh = fauxGithub(RACINE);
fauxGemini();
const R2 = fauxR2();
const D1 = await fauxD1();
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };

// La porte du socle, simulée : la session de dictée et la remise au propre, avec leurs pannes.
const SOCLE = { duree: 300, session: "ok", propre: "ok", delaiSession: 0, delaiPropre: 0, sessions: 0, propres: [] };
const nettoyer = (t) => { const s = t.replace(/\beuh\s+/gi, "").trim(); return s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? "" : "."); };
{
  const vrai = globalThis.fetch;
  const att = (ms) => new Promise((r) => setTimeout(r, ms));
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (!u.startsWith("https://porte.socle.test/")) return vrai(url, init);
    const chemin = new URL(u).pathname;
    if (chemin.endsWith("/dictee")) {
      SOCLE.sessions++;
      if (SOCLE.delaiSession) await att(SOCLE.delaiSession);
      if (SOCLE.session === "trop") return new Response("{}", { status: 429, headers: { "retry-after": "30" } });
      if (SOCLE.session === "panne") return new Response("{}", { status: 502 });
      const jeton = "jeton" + "x".repeat(20) + SOCLE.sessions;
      return Response.json({ jeton, adresse: `wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=m&token=${jeton}`, mots: ["Marion Dubois", "Cologny"], duree: SOCLE.duree });
    }
    if (chemin.endsWith("/dictee/propre")) {
      const { texte } = JSON.parse(init.body);
      SOCLE.propres.push(texte); SOCLE.propreLe = Date.now();
      if (SOCLE.delaiPropre) await att(SOCLE.delaiPropre);
      if (SOCLE.propre === "panne") return new Response("{}", { status: 502 });
      return Response.json({ texte: nettoyer(texte) });
    }
    return new Response("{}", { status: 200 });
  };
}
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: "gregory-lyonnet", email: EMAIL, role: "admin", hash: await fabriquerHash(MDP) }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30), PHOTOS: R2, RECHERCHES: D1,
  ACCES_SECRET: "a".repeat(40), COMPTEURS: D1, SOCLE_URL: "https://porte.socle.test", SOCLE_SITE_CLE: "c".repeat(40),
  ASSETS: {
    fetch(requete) {
      let p = decodeURIComponent(new URL(requete.url).pathname);
      if (p.endsWith("/")) p += "index.html";
      const f = path.join(SITE, p);
      if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response("absent", { status: 404 });
      return new Response(fs.readFileSync(f), { headers: { "content-type": TYPES[path.extname(f)] || "application/octet-stream" } });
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
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}
const att = (ms) => new Promise((r) => setTimeout(r, ms));
// Le faux micro de Chromium : l'accord donné d'office, un son de test.
const ARGS = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"];
const navigateur = await chromium.launch({ args: ARGS }).catch(() => chromium.launch({ channel: "chrome", args: ARGS }));
const erreurs = [];

// Le faux service de transcription, dans la page : chaque WebSocket ouvert démarre seul (sauf __wsMuet), garde ce
// qu'il reçoit, et fige le provisoire quand la page le demande (commit).
const FAUX_WS = () => {
  window.__ws = [];
  window.__wsMuet = false;
  window.__refus = false;
  class FauxWS {
    constructor(adresse) {
      this.adresse = adresse; this.readyState = 0; this.recus = []; this.ferme = false; this.p = "";
      __ws.push(this);
      setTimeout(() => { if (!__wsMuet && !this.ferme) this.demarrer(); }, 40);
    }
    send(t) {
      const m = JSON.parse(t);
      this.recus.push(m);
      if (m.commit) setTimeout(() => { if (this.p) this.fige(this.p); }, 30);
    }
    close() { if (this.ferme) return; this.ferme = true; this.readyState = 3; setTimeout(() => this.onclose && this.onclose({}), 0); }
    demarrer() { this.readyState = 1; this.dire({ message_type: "session_started", session_id: "s" }); }
    dire(m) { if (this.onmessage) this.onmessage({ data: JSON.stringify(m) }); }
    partiel(t) { this.p = t; this.dire({ message_type: "partial_transcript", text: t }); }
    fige(t) { this.p = ""; this.dire({ message_type: "committed_transcript", text: t }); }
    couper() { this.ferme = true; this.readyState = 3; if (this.onclose) this.onclose({}); }
  }
  window.WebSocket = FauxWS;
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  window.__flux = [];
  navigator.mediaDevices.getUserMedia = (c) => (window.__refus ? Promise.reject(new DOMException("refusé", "NotAllowedError")) : gum(c).then((f) => { __flux.push(f); return f; }));
};

async function connecter(contexte) {
  await contexte.addInitScript(FAUX_WS);
  const page = await contexte.newPage();
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(ADRESSE + "/gestion/connexion");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="pass"]', MDP);
  await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').click()]);
  await page.waitForFunction(() => typeof S !== "undefined" && S.pret);
  return page;
}
const outils = (page) => {
  const api = (m, c, corps) => page.evaluate(async ([m, c, corps]) => { const r = await fetch("/api/gestion" + c, { method: m, headers: { "Content-Type": "application/json" }, body: corps ? JSON.stringify(corps) : undefined }); return { statut: r.status, ...(await r.json().catch(() => ({}))) }; }, [m, c, corps]);
  const capture = async (nom) => { if (process.env.CAPTURES) await att(300), await page.screenshot({ path: path.join(process.env.CAPTURES, nom + ".png") }); };
  const texteSrv = async (id) => (await api("GET", "/notes")).notes.find((n) => n.id === id).texte;
  const toast = () => page.evaluate(() => { const t = document.getElementById("n-toast"); return t && !t.hidden ? t.innerText.replace(/\s+/g, " ").trim() : ""; });
  const toastVu = (texte) => page.waitForFunction((t) => { const e = document.getElementById("n-toast"); return e && !e.hidden && e.innerText.includes(t); }, texte, { timeout: 6000 }).then(() => true, () => false);
  const ws = (code, arg) => page.evaluate(code, arg);
  const etat = () => page.evaluate(() => (window.ESPACE_NOTES && document.querySelector("[data-dictee-micro]") ? document.querySelector("[data-dictee-micro]").getAttribute("aria-label") + "|" + document.querySelector("[data-dictee-micro]").textContent.trim() : ""));
  const attendreEcoute = () => page.waitForFunction(() => { const b = document.querySelector("[data-dictee-micro]"); return b && b.getAttribute("aria-label") === "Arrêter la dictée"; }, null, { timeout: 8000 }).then(() => true, () => false);
  const attendreRepos = () => page.waitForFunction(() => { const b = document.querySelector("[data-dictee-micro]"); return b && b.getAttribute("aria-label") === "Dicter" && !b.disabled; }, null, { timeout: 10000 }).then(() => true, () => false);
  const boutonToast = () => page.evaluate(() => { const b = document.querySelector('#n-toast:not([hidden]) [data-a="n-toast-annuler"]'); return b ? Math.round(b.getBoundingClientRect().height) : 0; });
  const champ = () => page.evaluate(() => document.getElementById("n-texte").value);
  const vue = () => page.evaluate(() => { const v = document.getElementById("n-dictee-vue"); return v ? { texte: v.textContent, gris: [...v.querySelectorAll(".n-prov")].map((x) => x.textContent).join("|") } : null; });
  return { api, capture, texteSrv, toast, toastVu, ws, etat, attendreEcoute, attendreRepos, vue, boutonToast, champ };
};
const sansSignes = (page) => page.evaluate(() => !/[·—]/.test(document.body.innerText) && !/eleven|scribe/i.test(document.documentElement.outerHTML));

const CORPS = "Villa de Cologny, suivi après la visite du 12.12.";
try {
  /* ─── Le bureau ─── */
  console.log("La dictée au bureau");
  const ctxB = await navigateur.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await connecter(ctxB);
  const T = outils(page);
  const id = (await T.api("POST", "/notes", { texte: "Marion Dubois\n" + CORPS })).note.id;
  const idB = (await T.api("POST", "/notes", { texte: "Seconde note\nÀ compléter." })).note.id;
  await page.evaluate(() => A.aller("notes"));
  await page.waitForFunction((id) => document.querySelector(`[data-carte="${id}"]`), id);
  await page.click(`[data-carte="${id}"] .n-titre`);
  await page.waitForSelector(`[data-carte="${id}"] .n-outils`);
  const barre = await page.evaluate((id) => [...document.querySelectorAll(`[data-carte="${id}"] .n-outils button`)].map((b) => b.getAttribute("aria-label")), id);
  cas("repos : le micro « Dicter » dans la barre de la note, avant le menu Plus", barre.join("|") === "Ajouter une case à cocher|Rappel|Dicter|Plus d’options");
  await T.capture("dictee-bureau-1-repos");
  await page.click(`[data-carte="${id}"] [data-a="n-panneau"][data-v="plus"]`);
  cas("« Dicter » reste aussi dans le menu Plus", await page.locator('#n-calque [data-a="n-dicter"]', { hasText: "Dicter" }).count() === 1);
  await page.click(`[data-carte="${id}"] [data-a="n-panneau"][data-v="plus"]`);

  // L'ouverture, puis l'écoute.
  SOCLE.delaiSession = 500;
  await page.click(`[data-carte="${id}"] [data-a="n-dicter"]`);
  await page.waitForSelector('[data-dictee-micro][aria-busy="true"]', { timeout: 3000 }).catch(() => {});
  cas("ouverture : le micro devient une roue, occupé", await page.locator('[data-dictee-micro][aria-busy="true"]').count() === 1);
  await T.capture("dictee-bureau-2-ouverture");
  SOCLE.delaiSession = 0;
  cas("écoute : le bouton « Arrêter la dictée » montre le temps écoulé", await T.attendreEcoute() && /^Arrêter la dictée\|0:0\d$/.test(await T.etat()));
  await att(2100);
  cas("le minuteur avance (m:ss)", /\|0:0[2-3]$/.test(await T.etat()));
  cas("rien d'autre ne dit « j'écoute » (décision 53)", !(await page.evaluate(() => /écoute/i.test(document.body.innerText))));
  cas("le champ passe en lecture seule pendant la dictée", await page.evaluate(() => document.getElementById("n-texte").readOnly));
  const audio = await T.ws(() => { const r = __ws[0].recus; return { premier: r[0].message_type, mots: (r[0].keyterms || []).join(), paquets: r.filter((m) => m.message_type === "input_audio_chunk").length, taux: r.filter((m) => m.message_type === "input_audio_chunk").every((m) => m.sample_rate === 16000 && atob(m.audio_base_64).length === 3200) }; });
  cas("le vrai micro (simulé par Chromium) part en PCM 16 kHz, par paquets de 100 ms", audio.paquets >= 10 && audio.taux);
  cas("les mots-clés partent à l'ouverture de la session", audio.premier === "update_keyterms" && audio.mots === "Marion Dubois,Cologny");
  await T.ws(() => __ws[0].partiel("euh rappeler Marion Dubois"));
  await att(100);
  let v = await T.vue();
  cas("le texte provisoire s'écrit en direct, en gris, à la suite du texte", v && v.texte === CORPS + "\neuh rappeler Marion Dubois" && v.gris === "euh rappeler Marion Dubois");
  await T.ws(() => { __ws[0].fige("euh rappeler Marion Dubois jeudi pour la villa de Cologny"); __ws[0].partiel("plutôt en fin de journée"); });
  await att(100);
  v = await T.vue();
  cas("à la pause le texte se fige (noir), le provisoire suit en gris", v.texte === CORPS + "\neuh rappeler Marion Dubois jeudi pour la villa de Cologny plutôt en fin de journée" && v.gris === "plutôt en fin de journée");
  await T.capture("dictee-bureau-3-ecoute");
  await att(1500);
  cas("le texte dicté brut n'est pas enregistré", !(await T.texteSrv(id)).includes("rappeler"));

  // L'arrêt : la mise au propre, puis le texte posé.
  SOCLE.delaiPropre = 800;
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-dictee-place .n-puce-d", { timeout: 3000 }).catch(() => {});
  cas("mise au propre : la puce, le micro grisé, le texte dicté en gris", await page.locator(".n-dictee-place .n-puce-d", { hasText: "Mise au propre" }).count() === 1
    && await page.locator("[data-dictee-micro]:disabled").count() === 1 && (await T.vue()).gris.includes("rappeler"));
  await T.capture("dictee-bureau-4-mise-au-propre");
  SOCLE.delaiPropre = 0;
  cas("texte posé : « Texte remis au propre », avec « Annuler »", await T.toastVu("Texte remis au propre") && (await T.toast()) === "Texte remis au propre Annuler");
  const propre = "Rappeler Marion Dubois jeudi pour la villa de Cologny plutôt en fin de journée.";
  cas("le texte remis au propre est dans le champ, à la place du texte dicté", await page.evaluate(() => document.getElementById("n-texte").value) === CORPS + "\n" + propre
    && await page.evaluate(() => !document.getElementById("n-dictee-vue") && !document.getElementById("n-texte").readOnly && !document.getElementById("n-texte").hidden));
  cas("une seule remise au propre, avec tout le texte dicté", SOCLE.propres.length === 1 && SOCLE.propres[0] === "euh rappeler Marion Dubois jeudi pour la villa de Cologny plutôt en fin de journée");
  await T.capture("dictee-bureau-5-texte-pose");
  await page.waitForFunction(async () => true);
  await att(1600);
  cas("le texte propre est enregistré", (await T.texteSrv(id)) === "Marion Dubois\n" + CORPS + "\n" + propre);
  cas("le micro revient à « Dicter »", await T.attendreRepos());
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await att(1600);
  cas("Annuler : le texte dicté tel quel revient, et part au serveur", await page.evaluate(() => document.getElementById("n-texte").value) === CORPS + "\neuh rappeler Marion Dubois jeudi pour la villa de Cologny plutôt en fin de journée"
    && (await T.texteSrv(id)).endsWith("euh rappeler Marion Dubois jeudi pour la villa de Cologny plutôt en fin de journée"));

  // Au curseur : au milieu du texte, puis Annuler qui s'efface après 8 s.
  await page.evaluate(() => { const t = document.getElementById("n-texte"); t.focus(); });
  await page.evaluate((c) => { const t = document.getElementById("n-texte"); t.value = c; t.dispatchEvent(new Event("input", { bubbles: true })); const k = c.indexOf(","); t.setSelectionRange(k, k); }, CORPS);
  await page.click('[data-a="n-dicter"]');
  await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh au bord du lac"));
  await att(100);
  cas("le texte dicté s'écrit à l'endroit du curseur", (await T.vue()).texte === "Villa de Cologny au bord du lac, suivi après la visite du 12.12.".replace("au bord du lac", "euh au bord du lac"));
  await page.click('[data-a="n-dicter-stop"]');
  await T.toastVu("Texte remis au propre");
  cas("posé au curseur, propre", await page.evaluate(() => document.getElementById("n-texte").value) === "Villa de Cologny Au bord du lac., suivi après la visite du 12.12.");
  await page.evaluate(() => A["n-dicter"]("note-absente"));
  cas("une dictée qui ne se lance pas laisse le toast « Annuler » de la précédente", (await T.toast()) === "Texte remis au propre Annuler");
  await att(8300);
  cas("« Annuler » disparaît au bout de 8 s", (await T.toast()) === "");

  // Une nouvelle dictée chasse le toast de la précédente ; pendant la dictée, l'« Annuler » d'un autre geste ne passe pas.
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh encore une phrase"));
  await page.click('[data-a="n-dicter-stop"]');
  await T.toastVu("Texte remis au propre");
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  cas("une nouvelle dictée retire le toast « Texte remis au propre / Annuler » de la précédente", (await T.toast()) === "");
  await page.evaluate(() => { window.__annule = false; OUTILS_NOTES.toastN("Un autre geste", () => { window.__annule = true; }); });
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  cas("pendant la dictée, l'« Annuler » d'un autre toast ne passe pas : l'écoute s'arrête, rien n'est défait", await T.attendreRepos() && !(await page.evaluate(() => window.__annule)));

  // « Annuler » remplace le texte posé là où il a été posé, pas sa première occurrence.
  const avecDouble = "Rappel.\n" + CORPS;
  await page.evaluate((c) => { const t = document.getElementById("n-texte"); t.focus(); t.value = c; t.dispatchEvent(new Event("input", { bubbles: true })); t.setSelectionRange(c.length, c.length); }, avecDouble);
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh rappel"));
  await page.click('[data-a="n-dicter-stop"]');
  await T.toastVu("Texte remis au propre");
  const pose = await T.champ();
  await page.evaluate(() => { const t = document.getElementById("n-texte"); t.focus(); t.value += " ok"; t.dispatchEvent(new Event("input", { bubbles: true })); });
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  cas("« Annuler » remet le texte dicté à sa place, même si le même texte est plus haut", pose === avecDouble + "\nRappel." && (await T.champ()) === avecDouble + "\neuh rappel ok");
  // …et seulement dans l'écriture encore ouverte.
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh fermer la note"));
  await page.click('[data-a="n-dicter-stop"]');
  await T.toastVu("Texte remis au propre");
  await page.mouse.click(1300, 900);
  await page.waitForFunction(() => !ESPACE_NOTES.ed, null, { timeout: 3000 }).catch(() => {});
  cas("la note fermée : le toast « Annuler » de sa dictée s'en va avec elle", (await T.toast()) === "");
  await att(1600);
  const ferme = await T.texteSrv(id);
  cas("…et le texte remis au propre reste enregistré", ferme.includes("Fermer la note.") && !ferme.includes("euh fermer"));
  await page.click(`[data-carte="${id}"] .n-titre`);
  await page.waitForSelector(`[data-carte="${id}"] .n-outils`);

  // Un geste ailleurs pendant l'écoute l'arrête, sans fermer la note.
  await page.click('[data-a="n-dicter"]');
  await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("encore un mot"));
  await page.mouse.click(1300, 900);
  await T.toastVu("Texte remis au propre");
  cas("un clic ailleurs arrête l'écoute ; la note reste ouverte", await page.evaluate((id) => ESPACE_NOTES.ed && ESPACE_NOTES.ed.id === id, id));

  // L'échec de la mise au propre : rien d'enregistré avant le choix.
  const avantEchec = await T.texteSrv(id);
  SOCLE.propre = "panne";
  await page.click('[data-a="n-dicter"]');
  await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh un texte qui ne passe pas"));
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-choix-d", { timeout: 6000 }).catch(() => {});
  const choix = await page.evaluate(() => [...document.querySelectorAll(".n-choix-d button")].map((b) => b.textContent).join("|"));
  cas("échec : « Non enregistrée », Réessayer, Garder tel quel, Supprimer", choix === "Réessayer|Garder tel quel|Supprimer" && await page.locator(".n-dictee-place .n-puce-d.rouge", { hasText: "Non enregistrée" }).count() === 1);
  await T.capture("dictee-bureau-10b-echec-choix");
  const m = await page.evaluate(() => { const v = document.getElementById("n-dictee-vue").getBoundingClientRect(), p = document.querySelector(".n-dictee-place .n-puce-d").getBoundingClientRect(), c = document.querySelector(".n-choix-d").getBoundingClientRect(), b = document.querySelector(".n-dictee-place").getBoundingClientRect(), d = document.querySelector(".n-dictee-place").closest(".n-carte").querySelector(".n-date").getBoundingClientRect(); return { texte: Math.round(p.top - v.bottom), puce: Math.round(c.top - p.bottom), date: Math.round(d.top - b.bottom) }; });
  cas("16 px au moins entre le texte, la puce et le choix", m.texte >= 16 && m.puce >= 16);
  cas("16 px entre le choix et la date", m.date === 16);
  if (m.date !== 16) console.log("       " + JSON.stringify(m));
  await att(2000);
  cas("rien n'est enregistré tant que Greg n'a pas choisi", (await T.texteSrv(id)) === avantEchec && SOCLE.propres.at(-1) === "euh un texte qui ne passe pas" && SOCLE.propres.filter((t) => t === "euh un texte qui ne passe pas").length === 1);
  await page.click(`[data-carte="${id}"] [data-a="n-panneau"][data-v="rappel"]`).catch(() => {});
  cas("pendant le choix, les autres gestes attendent", await page.locator("#n-calque .n-pop").count() === 0 && await page.locator(".n-choix-d").count() === 1);
  SOCLE.propre = "ok";
  await page.click('[data-a="n-dictee-reessayer"]');
  cas("Réessayer : le texte passe et se pose", await page.waitForFunction(() => document.getElementById("n-texte").value.includes("Un texte qui ne passe pas.") && !document.getElementById("n-texte").hidden, null, { timeout: 6000 }).then(() => true, () => false));
  SOCLE.propre = "panne";
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh garde-moi"));
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-choix-d", { timeout: 6000 });
  await page.click('[data-a="n-dictee-garder"]');
  await att(1600);
  cas("Garder tel quel : le texte dicté est posé et enregistré tel quel", (await T.texteSrv(id)).includes("euh garde-moi") && (await page.evaluate(() => document.getElementById("n-texte").value)).includes("euh garde-moi"));
  const avantSuppr = await T.texteSrv(id);
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("efface-moi"));
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-choix-d", { timeout: 6000 });
  await page.click('[data-a="n-dictee-supprimer"]');
  await att(1600);
  cas("Supprimer : le texte dicté disparaît, la note reste comme avant", (await T.texteSrv(id)) === avantSuppr && !(await page.evaluate(() => document.getElementById("n-texte").value)).includes("efface-moi"));
  SOCLE.propre = "ok";

  // Les erreurs à l'ouverture.
  SOCLE.session = "trop";
  await page.click('[data-a="n-dicter"]');
  cas("trop de dictées (429) : le toast de la toile, le micro revient", await T.toastVu("Trop de dictées en peu de temps. Réessayez dans un instant.") && await T.attendreRepos());
  await T.capture("dictee-bureau-9-trop-de-dictees");
  SOCLE.session = "panne";
  await page.click('[data-a="n-dicter"]');
  cas("service en panne (502) : « La dictée ne répond pas »", await T.toastVu("La dictée ne répond pas. Réessayez dans un instant.") && await T.attendreRepos());
  SOCLE.session = "ok";
  await page.evaluate(() => { __wsMuet = true; });
  await page.click('[data-a="n-dicter"]');
  await att(10500);
  cas("sans réponse en 10 s : « La dictée ne répond pas »", await T.toastVu("La dictée ne répond pas. Réessayez dans un instant.") && await T.attendreRepos());
  await T.capture("dictee-bureau-9-sans-reponse");
  await page.evaluate(() => { __wsMuet = false; });

  // La connexion coupée, puis Reprendre.
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => { __ws.at(-1).fige("euh avant la coupure"); __ws.at(-1).partiel("et un bout"); });
  await T.ws(() => __ws.at(-1).couper());
  cas("connexion coupée : le toast de la toile, avec « Reprendre »", await T.toastVu("Connexion coupée. Le texte dicté est gardé.") && (await T.toast()) === "Connexion coupée. Le texte dicté est gardé. Reprendre");
  cas("le texte dicté est gardé, provisoire compris", (await page.evaluate(() => document.getElementById("n-texte").value)).includes("Avant la coupure et un bout."));
  await T.capture("dictee-bureau-7-connexion-coupee");
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  cas("Reprendre relance la dictée à la suite", await T.attendreEcoute());
  await page.click('[data-a="n-dicter-stop"]'); await T.attendreRepos();

  // Le relais : une session de 12 s, le relais part à sa moitié (à 0:06), jamais avant.
  SOCLE.duree = 12;
  const avantRelais = await T.ws(() => __ws.length);
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("première session"));
  await att(4500);
  cas("une session courte n'est pas relayée avant sa moitié", (await T.ws(() => __ws.length)) === avantRelais + 1);
  await att(3300);
  const relais = await T.ws(() => ({ n: __ws.length, ancienne: __ws.at(-2).recus.some((m) => m.commit), fermee: __ws.at(-2).ferme }));
  cas("relais : une seconde session s'ouvre d'elle-même, l'ancienne fige et se ferme", relais.n === avantRelais + 2 && relais.ancienne && relais.fermee);
  cas("le minuteur continue pendant le relais", /\|0:0[6-8]$/.test(await T.etat()));
  await T.ws(() => __ws.at(-1).fige("seconde session"));
  await att(100);
  const apresRelais = (await T.vue()).texte;
  cas("le texte continue dans l'ordre", apresRelais.includes("première session seconde session"));
  if (!apresRelais.includes("première session seconde session")) console.log("       " + JSON.stringify(apresRelais) + " " + JSON.stringify(relais));
  await T.capture("dictee-bureau-11-relais");
  SOCLE.duree = 300;
  await page.click('[data-a="n-dicter-stop"]'); await T.attendreRepos();

  // Le micro refusé.
  await page.evaluate(() => { __refus = true; });
  await page.click('[data-a="n-dicter"]');
  cas("micro refusé : le toast du bureau, le micro barré « Micro bloqué »", await T.toastVu("Le micro est bloqué. Autorisez-le dans le navigateur.") && await page.locator('[data-dictee-micro][aria-label="Micro bloqué"]').count() === 1);
  await T.capture("dictee-bureau-6-micro-refuse");
  await page.evaluate(() => { __refus = false; });
  await page.click('[data-a="n-dicter"]');
  cas("le micro autorisé ensuite : l'écoute repart", await T.attendreEcoute());
  await page.click('[data-a="n-dicter-stop"]'); await T.attendreRepos();
  cas("ni point médian, ni tiret long, ni nom de service dans la page", await sansSignes(page));

  // La note fermée pendant la mise au propre, puis rouverte : la même écriture reprend, avec la dictée.
  const fermerRouvrir = async () => { await page.setViewportSize({ width: 900, height: 1000 }); await att(300); await page.setViewportSize({ width: 1440, height: 1000 }); await att(400); };
  SOCLE.delaiPropre = 3000;
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh dicté puis rouvert"));
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-dictee-place .n-puce-d", { timeout: 3000 });
  const ecartDate = await page.evaluate((id) => { const c = document.querySelector(`[data-carte="${id}"]`), p = c.querySelector(".n-dictee-place").getBoundingClientRect(), d = c.querySelector(".n-date").getBoundingClientRect(); return Math.round(d.top - p.bottom); }, id);
  const ecartSans = await page.evaluate((id) => { const d = document.querySelector(`[data-carte="${id}"] .n-date`); let a = d.previousElementSibling; while (a && !a.getBoundingClientRect().height) a = a.previousElementSibling; return Math.round(d.getBoundingClientRect().top - a.getBoundingClientRect().bottom); }, idB);
  cas("au bureau, 16 px entre la puce « Mise au propre » et la date ; une carte sans dictée garde ses 8 px", ecartDate === 16 && ecartSans === 8);
  if (ecartDate !== 16 || ecartSans !== 8) console.log("       " + JSON.stringify({ ecartDate, ecartSans }));
  await fermerRouvrir();
  await page.click(`[data-carte="${id}"] .n-titre`);
  const rouverte = await page.evaluate((id) => { const c = document.querySelector(`[data-carte="${id}"]`), v = c && c.querySelector("#n-dictee-vue"); return { vue: v ? v.textContent : "", puce: !!(c && c.querySelector(".n-dictee-place .n-puce-d")), micro: !!(c && c.querySelector("[data-dictee-micro]:disabled")) }; }, id);
  cas("note rouverte pendant la mise au propre : la même écriture, le texte dicté en gris, la puce, le micro grisé", rouverte.vue.includes("euh dicté puis rouvert") && rouverte.puce && rouverte.micro);
  cas("…le texte remis au propre s'y pose", await page.waitForFunction(() => { const t = document.getElementById("n-texte"); return t && !t.hidden && t.value.includes("Dicté puis rouvert."); }, null, { timeout: 6000 }).then(() => true, () => false));
  await att(1600);
  cas("…et part au serveur, sans conflit montré à Greg", (await T.texteSrv(id)).includes("Dicté puis rouvert.") && await page.locator(".n-conflit").count() === 0);

  // Une autre note ouverte en édition, puis la note de la dictée rouverte avant la pose : l'autre se ferme à l'écran,
  // ce que Greg tape ne va dans aucune des deux, chacune garde son texte et son titre.
  SOCLE.delaiPropre = 4000;
  const titreA = (await T.texteSrv(id)).split("\n")[0], texteB = await T.texteSrv(idB);
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh repris depuis une autre note"));
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-dictee-place .n-puce-d", { timeout: 3000 });
  await fermerRouvrir();
  await page.click(`[data-carte="${idB}"] .n-titre`);
  await page.evaluate((idB) => A["n-editer-carte"](idB), idB);
  await att(200);
  await page.click(`[data-carte="${id}"] .n-titre`);
  await att(200);
  const reprise = await page.evaluate(({ id, idB }) => ({ ed: ESPACE_NOTES.ed && ESPACE_NOTES.ed.id, champB: !!document.querySelector(`[data-carte="${idB}"] #n-texte, [data-carte="${idB}"] #n-titre`), vueA: !!document.querySelector(`[data-carte="${id}"] #n-dictee-vue`) }), { id, idB });
  cas("note de la dictée rouverte depuis une autre note en édition : l'autre se ferme à l'écran, la dictée s'y montre", reprise.ed === id && !reprise.champB && reprise.vueA);
  if (!(reprise.ed === id && !reprise.champB && reprise.vueA)) console.log("       " + JSON.stringify(reprise));
  // Greg tape dans ce que l'écran montre de l'autre note (rien, si elle est bien fermée).
  await page.evaluate((idB) => { for (const c of document.querySelectorAll(`[data-carte="${idB}"] #n-texte, [data-carte="${idB}"] #n-titre`)) { if (c.readOnly) continue; c.value += " Tapé dans l'autre note."; c.dispatchEvent(new Event("input", { bubbles: true })); } }, idB);
  await page.waitForFunction(() => { const t = document.getElementById("n-texte"); return t && !t.hidden && t.value.includes("Repris depuis une autre note."); }, null, { timeout: 7000 }).catch(() => {});
  await att(1600);
  const apresA = await T.texteSrv(id), apresB = await T.texteSrv(idB), carteB = await page.evaluate((idB) => document.querySelector(`[data-carte="${idB}"]`).innerText, idB);
  cas("…à la pose, le texte dicté va dans sa note, l'autre garde le sien, sur le serveur et à l'écran", apresA.includes("Repris depuis une autre note.") && !apresA.includes("Tapé dans l'autre note.") && apresB === texteB && !carteB.includes("Repris depuis une autre note."));
  cas("…et la note de la dictée garde son titre", apresA.split("\n")[0] === titreA);
  if (apresA.split("\n")[0] !== titreA || apresB !== texteB) console.log("       " + JSON.stringify({ apresA, apresB, titreA, texteB }));

  // « Case à cocher » sur la note rouverte pendant sa mise au propre : la case reste après la pose.
  SOCLE.delaiPropre = 3000;
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh avec une case ensuite"));
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-dictee-place .n-puce-d", { timeout: 3000 });
  await fermerRouvrir();
  await page.evaluate((id) => A["n-ajouter-case"](id), id);
  cas("case ajoutée pendant la mise au propre : elle se montre au bout de la note", (await page.evaluate(() => (document.getElementById("n-dictee-vue") || {}).textContent || "")).endsWith("\n[] "));
  await page.waitForFunction(() => { const t = document.getElementById("n-texte"); return t && !t.hidden && t.value.includes("Avec une case ensuite."); }, null, { timeout: 6000 }).catch(() => {});
  await att(1600);
  const avecCase = await T.texteSrv(id);
  cas("…et elle reste après la pose, sur le serveur", /Avec une case ensuite\.\n\[\]$/.test(avecCase));
  if (!/Avec une case ensuite\.\n\[\]$/.test(avecCase)) console.log("       " + JSON.stringify(avecCase.slice(-80)));

  // Une autre note ouverte pendant que la dictée de la première se termine : son micro attend, ce que Greg y écrit part.
  SOCLE.delaiPropre = 3000;
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh dicté avant de changer de note"));
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-dictee-place .n-puce-d", { timeout: 3000 });
  await fermerRouvrir();
  await page.click(`[data-carte="${idB}"] .n-titre`);
  await page.evaluate((idB) => A["n-editer-carte"](idB), idB);
  cas("une autre note ouverte pendant la mise au propre : son micro est grisé", await page.locator(`[data-carte="${idB}"] [data-dictee-micro]:disabled`).count() === 1);
  await page.click(`[data-carte="${idB}"] [data-a="n-panneau"][data-v="plus"]`);
  cas("…et « Dicter » de son menu Plus aussi", await page.locator('.n-pop [data-a="n-dicter"]:disabled').count() === 1);
  // Greg écrit 600 ms avant la fin de la mise au propre : son envoi est prévu 600 ms après.
  for (let i = 0; i < 60 && SOCLE.propres.at(-1) !== "euh dicté avant de changer de note"; i++) await att(50);
  const t0 = SOCLE.propreLe;
  await att(Math.max(0, t0 + 2400 - Date.now()));
  await page.evaluate(() => { const t = document.getElementById("n-texte"); t.value += " Écrit pendant la mise au propre."; t.dispatchEvent(new Event("input", { bubbles: true })); });
  cas("…et revient à « Dicter » quand la dictée de l'autre note est finie", await page.waitForFunction((idB) => { const b = document.querySelector(`[data-carte="${idB}"] [data-dictee-micro]`); return b && !b.disabled && b.getAttribute("aria-label") === "Dicter"; }, idB, { timeout: 6000 }).then(() => true, () => false));
  cas("…comme « Dicter » de son menu Plus", await page.locator('.n-pop [data-a="n-dicter"]:not(:disabled)').count() === 1);
  await page.click(`[data-carte="${idB}"] [data-a="n-panneau"][data-v="plus"]`);
  await att(Math.max(0, t0 + 5000 - Date.now()));
  cas("ce que Greg écrit dans l'autre note part au serveur (la dictée n'annule pas son envoi)", (await T.texteSrv(idB)).includes("Écrit pendant la mise au propre.") && (await T.texteSrv(id)).includes("Dicté avant de changer de note."));

  // Une note neuve fermée pendant sa mise au propre, puis une autre « Nouvelle note » : chacune reste la sienne.
  await page.mouse.click(1300, 900);
  await page.waitForFunction(() => !ESPACE_NOTES.ed, null, { timeout: 3000 });
  await page.evaluate(() => A["n-nouvelle"]());
  await page.waitForSelector('[data-carte="neuve"] [data-a="n-dicter"]');
  await page.click('[data-carte="neuve"] [data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh note neuve dictée"));
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-dictee-place .n-puce-d", { timeout: 3000 });
  await fermerRouvrir();
  await page.evaluate(() => A["n-nouvelle"]());
  await page.waitForSelector('[data-carte="neuve"]');
  await att(4000);
  const neuves = await page.evaluate(() => ({ choix: ESPACE_NOTES.choix, ed: ESPACE_NOTES.ed && ESPACE_NOTES.ed.id, carte: !!document.querySelector('[data-carte="neuve"].choisie #n-titre') }));
  cas("la note neuve dictée est créée sans prendre la place de la nouvelle note ouverte", neuves.choix === "neuve" && neuves.ed === "neuve" && neuves.carte
    && (await T.api("GET", "/notes")).notes.some((n) => n.texte.includes("Note neuve dictée.")));
  if (!(neuves.choix === "neuve" && neuves.carte)) console.log("       " + JSON.stringify(neuves));
  SOCLE.delaiPropre = 0;
  await page.click(`[data-carte="${id}"] .n-titre`);
  await page.waitForSelector(`[data-carte="${id}"] .n-outils`);

  // La fenêtre passe sous 1 099 px pendant l'écoute : la note se ferme, la dictée ne reste pas orpheline.
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => { __ws.at(-1).fige("euh dicté avant la fermeture"); __ws.at(-1).partiel("et la suite"); });
  await page.setViewportSize({ width: 900, height: 1000 });
  cas("note fermée pendant l'écoute : micro et session fermés", await page.waitForFunction(() => __ws.every((w) => w.ferme) && __flux.every((f) => f.getTracks().every((t) => t.readyState === "ended")), null, { timeout: 6000 }).then(() => true, () => false));
  await att(2000);
  cas("…le texte dicté est gardé dans la note, remis au propre", (await T.texteSrv(id)).includes("Dicté avant la fermeture et la suite."));
  cas("…sans toast pour une note qui n'est plus là", !(await T.toast()).includes("Annuler"));
  await page.click(`#n-sections [data-carte="${id}"] .n-ouvrir`);
  cas("…et les clics de la gestion marchent ensuite (la note s'ouvre)", await page.waitForSelector("#n-tel-calque .n-page", { timeout: 4000 }).then(() => true, () => false));
  await page.click('#n-tel-calque [data-a="n-fermer"]');
  await page.waitForFunction(() => !document.querySelector("#n-tel-calque .n-page"), null, { timeout: 4000 }).catch(() => {});
  await page.setViewportSize({ width: 1440, height: 1000 });
  await att(400);
  await page.click(`[data-carte="${id}"] .n-titre`);
  await page.waitForSelector(`[data-carte="${id}"] .n-outils`);
  // Fermée pendant la mise au propre : elle finit dans la note fermée, et le filet ne retient plus les clics.
  SOCLE.delaiPropre = 4000;
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh posé après la fermeture"));
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-dictee-place .n-puce-d", { timeout: 3000 });
  await page.setViewportSize({ width: 900, height: 1000 });
  await att(300);
  await page.click(`#n-sections [data-carte="${id}"] .n-ouvrir`);
  cas("note fermée pendant la mise au propre : les clics de la gestion passent aussitôt", await page.waitForSelector("#n-tel-calque .n-page", { timeout: 1500 }).then(() => true, () => false));
  cas("…et la note rouverte sur l'iPhone montre sa dictée", await page.locator("#n-tel-calque #n-dictee-vue").count() === 1);
  SOCLE.delaiPropre = 0;
  await att(4500);
  cas("…et le texte remis au propre se pose dans la note", (await T.texteSrv(id)).includes("Posé après la fermeture."));
  await page.click('#n-tel-calque [data-a="n-fermer"]').catch(() => {});
  await page.waitForFunction(() => !document.querySelector("#n-tel-calque .n-page"), null, { timeout: 4000 }).catch(() => {});
  await page.setViewportSize({ width: 1440, height: 1000 });
  await att(400);
  await page.click(`[data-carte="${id}"] .n-titre`);
  await page.waitForSelector(`[data-carte="${id}"] .n-outils`);
  // Fermée pendant un échec : personne ne peut plus choisir, le texte dicté est gardé tel quel.
  SOCLE.propre = "panne";
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh gardé si fermée"));
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-choix-d", { timeout: 6000 });
  await page.setViewportSize({ width: 900, height: 1000 });
  await att(1600);
  cas("note fermée pendant un échec : le texte dicté est gardé tel quel", (await T.texteSrv(id)).includes("euh gardé si fermée"));
  await page.click(`#n-sections [data-carte="${id}"] .n-ouvrir`);
  cas("…et les clics de la gestion marchent ensuite", await page.waitForSelector("#n-tel-calque .n-page", { timeout: 4000 }).then(() => true, () => false));
  SOCLE.propre = "ok";

  // Sur l'iPhone, une note fermée pendant sa mise au propre : « Dicter » du menu d'une autre note attend ; mise à la
  // corbeille, elle y reste, avec le texte dicté (plan, section 5).
  await page.click('#n-tel-calque [data-a="n-fermer"]').catch(() => {});
  await page.waitForFunction(() => !document.querySelector("#n-tel-calque .n-page"), null, { timeout: 4000 }).catch(() => {});
  await page.setViewportSize({ width: 1440, height: 1000 });
  await att(400);
  await page.click(`[data-carte="${id}"] .n-titre`);
  await page.waitForSelector(`[data-carte="${id}"] .n-outils`);
  SOCLE.delaiPropre = 4000;
  await page.click('[data-a="n-dicter"]'); await T.attendreEcoute();
  await T.ws(() => __ws.at(-1).fige("euh dicté avant la corbeille"));
  await page.click('[data-a="n-dicter-stop"]');
  await page.waitForSelector(".n-dictee-place .n-puce-d", { timeout: 3000 });
  await page.setViewportSize({ width: 900, height: 1000 });
  await att(300);
  await page.click(`#n-sections [data-carte="${idB}"] .n-ouvrir`);
  await page.waitForSelector("#n-tel-calque .n-page");
  await page.click('#n-tel-calque [data-a="n-menu"]');
  cas("iPhone : « Dicter » du menu d'une autre note est grisé pendant la mise au propre", await page.locator('.n-menu [data-a="n-dicter"]:disabled').count() === 1);
  await page.click(".n-menu-fond");
  await page.click('#n-tel-calque [data-a="n-fermer"]');
  await page.waitForFunction(() => !document.querySelector("#n-tel-calque .n-page"), null, { timeout: 4000 }).catch(() => {});
  await page.evaluate((id) => A["n-supprimer"](id), id);
  SOCLE.delaiPropre = 0;
  await att(5000);
  const jetee = (await T.api("GET", "/notes?corbeille=1")).notes.find((n) => n.id === id);
  cas("iPhone : la note mise à la corbeille pendant sa mise au propre y reste, avec le texte dicté", !!jetee && jetee.texte.includes("Dicté avant la corbeille.") && !(await T.api("GET", "/notes")).notes.some((n) => n.id === id));
  if (!jetee) console.log("       la note n'est plus à la corbeille");
  await ctxB.close();

  /* ─── Les gestes de la toile pendant la dictée, la dictée longue (bureau, 1440 x 900) ─── */
  console.log("Les gestes de la toile pendant la dictée");
  const ctxG = await navigateur.newContext({ viewport: { width: 1440, height: 900 } });
  const pg = await connecter(ctxG);
  const G = outils(pg);
  const placer = async (texte, x, y) => (await G.api("POST", "/notes", { texte, x, y })).note.id;
  const idL = await placer("Suivi Cologny\nLa note de la dictée.", 60, 60);
  const idO = await placer("Autre note\nÀ côté.", 420, 60);
  const idG1 = await placer("Groupe un\nPremière.", 820, 80), idG2 = await placer("Groupe deux\nSeconde.", 820, 300);
  const gidE = (await G.api("POST", "/notes/groupes", { notes: [idG1, idG2], nom: "Essai" })).groupe.id;
  const idP1 = await placer("Pile un\nA.", 60, 520), idP2 = await placer("Pile deux\nB.", 360, 520);
  const gidP = (await G.api("POST", "/notes/groupes", { notes: [idP1, idP2], nom: "Pile" })).groupe.id;
  await G.api("PUT", "/notes/groupes/" + gidP, { plie: true });
  await pg.evaluate(() => A.aller("notes"));
  await pg.waitForFunction((id) => document.querySelector(`#n-monde [data-carte="${id}"]`), idL);
  await pg.waitForSelector(`#n-monde .n-pile-g[data-groupe="${gidP}"]`);
  const boiteG = (sel) => pg.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom }; }, sel);
  const ouverteL = () => pg.evaluate((id) => !!(ESPACE_NOTES.ed && ESPACE_NOTES.ed.id === id), idL);
  const glisser = async (x, y, dx, dy, avant) => { await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x + 6, y + 6); await pg.mouse.move(x + dx, y + dy, { steps: 8 }); if (avant) await avant(); await pg.mouse.up(); };
  // Un lasso sur le fond, qui passe sur l'autre note.
  const lasso = async () => { const o = await boiteG(`#n-monde [data-carte="${idO}"]`); await glisser(o.x + o.w + 60, o.y + o.h + 60, -(o.w / 2 + 60), -(o.h / 2 + 60)); };
  const dicter = async (texte) => { await pg.click(`[data-carte="${idL}"] [data-a="n-dicter"]`); await G.attendreEcoute(); if (texte) await G.ws((t) => __ws.at(-1).fige(t), texte); };
  await pg.click(`[data-carte="${idL}"] .n-titre`);
  await pg.waitForSelector(`[data-carte="${idL}"] .n-outils`);

  // Le lasso : en écoute, il arrête l'écoute et la note reste ouverte ; pendant la mise au propre et le choix, rien.
  await dicter("euh un lasso pendant l'écoute");
  await lasso();
  cas("lasso sur le fond pendant l'écoute : l'écoute s'arrête, la note reste ouverte, rien n'est choisi", await G.toastVu("Texte remis au propre") && await ouverteL() && !(await pg.evaluate(() => ESPACE_NOTES.sel)));
  cas("…et le texte dicté se pose dans la note", (await G.champ()).includes("Un lasso pendant l'écoute."));
  SOCLE.delaiPropre = 2500;
  await dicter("euh un lasso pendant la mise au propre");
  await pg.click('[data-a="n-dicter-stop"]');
  await pg.waitForSelector(".n-dictee-place .n-puce-d", { timeout: 3000 });
  await lasso();
  cas("lasso pendant la mise au propre : rien ne bouge, la puce reste, la note reste ouverte", await ouverteL() && !(await pg.evaluate(() => ESPACE_NOTES.sel)) && await pg.locator(".n-dictee-place .n-puce-d").count() === 1 && await pg.locator("#n-lasso:not([hidden])").count() === 0);
  SOCLE.delaiPropre = 0;
  await G.toastVu("Texte remis au propre");
  await att(1600);
  const avantLasso = await G.texteSrv(idL);
  SOCLE.propre = "panne";
  await dicter("euh un lasso pendant le choix");
  await pg.click('[data-a="n-dicter-stop"]');
  await pg.waitForSelector(".n-choix-d", { timeout: 6000 });
  await lasso();
  await att(1600);
  cas("lasso pendant le choix d'un échec : rien n'est enregistré, le choix reste, la note reste ouverte", await ouverteL() && await pg.locator(".n-choix-d").count() === 1 && (await G.texteSrv(idL)) === avantLasso && !(await pg.evaluate(() => ESPACE_NOTES.sel)));
  await pg.click('[data-a="n-dictee-supprimer"]');
  SOCLE.propre = "ok";
  await G.attendreRepos();

  // Les autres gestes au pointeur : un groupe pris par son en-tête, une pile, une autre note ; la note reste ouverte.
  await dicter("euh les autres gestes");
  const tete = await boiteG(`#n-monde [data-tete="${gidE}"] .n-g-nb`);
  await glisser(tete.x + tete.w / 2, tete.y + tete.h / 2, 40, 30);
  await att(300);
  const apresGroupe = await ouverteL();
  const pile = await boiteG(`#n-monde .n-pile-g[data-groupe="${gidP}"]`);
  await glisser(pile.x + 30, pile.y + 40, 40, 20);
  await att(300);
  const apresPile = await ouverteL();
  const autre = await boiteG(`#n-monde [data-carte="${idO}"] .n-titre`);
  await glisser(autre.x + 10, autre.y + 6, 30, 200);
  await att(300);
  cas("pendant la dictée, prendre un groupe, une pile ou une autre note ne ferme pas la note", apresGroupe && apresPile && await ouverteL() && !!(await pg.$("#n-dictee-vue, #n-texte")));
  if (!(apresGroupe && apresPile)) console.log("       " + JSON.stringify({ apresGroupe, apresPile }));
  if (await pg.locator('[data-a="n-dicter-stop"]').count()) await pg.click('[data-a="n-dicter-stop"]');
  await G.attendreRepos();

  // Échap pendant un glisser : la carte revient, l'écoute continue ; sans glisser, Échap arrête l'écoute.
  await dicter("euh échap");
  const avantEchap = await boiteG(`#n-monde [data-carte="${idO}"]`);
  const titreO = await boiteG(`#n-monde [data-carte="${idO}"] .n-titre`);
  let pendant = null;
  await glisser(titreO.x + 10, titreO.y + 6, 120, 160, async () => { pendant = await boiteG(`#n-monde [data-carte="${idO}"]`); await pg.keyboard.press("Escape"); await att(50); });
  // La carte revient en glissant (0,45 s).
  await att(700);
  const apresEchap = await boiteG(`#n-monde [data-carte="${idO}"]`);
  cas("Échap pendant le glisser d'une autre note : elle revient à sa place, l'écoute continue", Math.abs(pendant.x - avantEchap.x) > 50 && Math.abs(apresEchap.x - avantEchap.x) < 1 && Math.abs(apresEchap.y - avantEchap.y) < 1
    && await pg.locator('[data-dictee-micro][aria-label="Arrêter la dictée"]').count() === 1 && await ouverteL());
  if (!(Math.abs(apresEchap.x - avantEchap.x) < 1)) console.log("       " + JSON.stringify({ avantEchap, pendant, apresEchap }));
  await pg.keyboard.press("Escape");
  cas("Échap sans glisser : l'écoute s'arrête, la note reste ouverte", await G.toastVu("Texte remis au propre") && await ouverteL());

  // « Case à cocher » de la note dictée, d'un vrai clic : pendant la mise au propre, puis après un échec.
  const caseL = `[data-carte="${idL}"] [data-a="n-ajouter-case"]`;
  SOCLE.delaiPropre = 2500;
  await dicter("euh une case au clic");
  await pg.click('[data-a="n-dicter-stop"]');
  await pg.waitForSelector(".n-dictee-place .n-puce-d", { timeout: 3000 });
  await pg.click(caseL);
  cas("clic sur « Case à cocher » pendant la mise au propre : la case se montre au bout de la note", (await G.vue() || { texte: "" }).texte.endsWith("\n[] "));
  SOCLE.delaiPropre = 0;
  await G.toastVu("Texte remis au propre");
  await att(1600);
  cas("…et reste après la pose, sur le serveur", /Une case au clic\.\n\[\]$/.test(await G.texteSrv(idL)));
  const avantCase = await G.texteSrv(idL);
  SOCLE.propre = "panne";
  await dicter("euh une case après un échec");
  await pg.click('[data-a="n-dicter-stop"]');
  await pg.waitForSelector(".n-choix-d", { timeout: 6000 });
  await pg.click(caseL);
  await att(1600);
  cas("clic sur « Case à cocher » après un échec : la case se montre, rien n'est enregistré avant le choix", (await G.vue() || { texte: "" }).texte.endsWith("[] ") && await pg.locator(".n-choix-d").count() === 1 && (await G.texteSrv(idL)) === avantCase);
  await pg.click('[data-a="n-dictee-garder"]');
  await att(1600);
  const garde = await G.texteSrv(idL), cases = (t) => t.split("[]").length - 1;
  cas("…« Garder tel quel » : le texte dicté et la case partent ensemble", garde.includes("euh une case après un échec") && cases(garde) === cases(avantCase) + 1 && /\[\]$/.test(garde));
  if (!(garde.includes("euh une case après un échec") && cases(garde) === cases(avantCase) + 1)) console.log("       " + JSON.stringify(garde.slice(-80)));
  SOCLE.propre = "ok";
  await G.attendreRepos();

  // La dictée longue : la dernière ligne, le gris compris, reste à l'écran ; puis le choix après un échec.
  const finD = () => pg.evaluate(() => {
    const f = document.querySelector("#n-dictee-vue .n-fin-d"), p = [...document.querySelectorAll("#n-dictee-vue .n-prov")].at(-1), z = document.getElementById("n-zone").getBoundingClientRect();
    return { fin: f ? Math.round(f.getBoundingClientRect().bottom) : 0, gris: p ? Math.round(p.getBoundingClientRect().bottom) : 0, bas: Math.round(Math.min(z.bottom, innerHeight)), haut: Math.round(z.top), vue: ESPACE_NOTES.vue.y };
  });
  const phrase = (i) => `phrase numéro ${i} de la longue dictée sur la villa de Cologny et son jardin`;
  await dicter();
  let pire = 0, derniere = null, vues = [];
  for (let i = 1; i <= 30; i++) {
    await G.ws(([t, p]) => { __ws.at(-1).fige(t); __ws.at(-1).partiel(p); }, [phrase(i), "et le provisoire " + i]);
    await att(60);
    derniere = await finD();
    vues.push(derniere.vue);
    pire = Math.max(pire, derniere.fin - derniere.bas, derniere.gris - derniere.bas);
  }
  const pas = vues.slice(1).map((v, i) => vues[i] - v).filter((d) => d > 0);
  cas(`bureau 1440 x 900 : pendant l'écoute, la dernière ligne et le gris restent dans la vue (dépassement le plus grand : ${pire} px)`, pire <= 0 && derniere.fin > derniere.haut && derniere.gris > derniere.haut);
  cas(`…la toile avance d'une ligne à la fois, sans recentrer (pas le plus grand : ${Math.max(0, ...pas)} px)`, pas.length > 0 && Math.max(...pas) <= 120);
  await G.capture("dictee-bureau-12-longue");
  // Greg déplace la toile pendant l'écoute : elle ne bouge plus d'elle-même.
  const vz = await boiteG("#n-zone");
  await pg.mouse.move(vz.x + vz.w - 80, vz.y + 200);
  await pg.mouse.wheel(0, -300);
  await att(100);
  const vueGreg = (await finD()).vue;
  for (let i = 31; i <= 36; i++) { await G.ws((t) => __ws.at(-1).fige(t), phrase(i)); await att(60); }
  cas("…Greg déplace la toile pendant l'écoute : elle ne suit plus d'elle-même", (await finD()).vue === vueGreg);
  SOCLE.propre = "panne";
  await pg.click('[data-a="n-dicter-stop"]');
  await pg.waitForSelector(".n-choix-d", { timeout: 8000 });
  await att(100);
  const choixB = await pg.evaluate(() => { const c = document.querySelector(".n-choix-d").getBoundingClientRect(), p = document.querySelector(".n-dictee-place .n-puce-d").getBoundingClientRect(), z = document.getElementById("n-zone").getBoundingClientRect(); return { choix: Math.round(c.bottom), puce: Math.round(p.top), bas: Math.round(Math.min(z.bottom, innerHeight)), haut: Math.round(z.top) }; });
  cas("…après un échec, la puce et les trois choix arrivent à l'écran", choixB.choix <= choixB.bas && choixB.puce >= choixB.haut);
  if (!(choixB.choix <= choixB.bas && choixB.puce >= choixB.haut)) console.log("       " + JSON.stringify(choixB));
  await G.capture("dictee-bureau-13-longue-echec");
  await pg.click('[data-a="n-dictee-supprimer"]');
  SOCLE.propre = "ok";
  await G.attendreRepos();
  cas("aucune erreur dans la page (gestes de la toile)", !erreurs.length);
  await ctxG.close();

  /* ─── L'iPhone ─── */
  console.log("La dictée sur l'iPhone");
  const ctxT = await navigateur.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const tel = await connecter(ctxT);
  const P = outils(tel);
  const idT = (await P.api("POST", "/notes", { texte: "Marion Dubois\n" + CORPS })).note.id;
  await tel.evaluate(() => A.aller("notes"));
  await tel.waitForFunction((id) => document.querySelector(`#n-sections [data-carte="${id}"]`), idT);
  await tel.tap(`#n-sections [data-carte="${idT}"] .n-ouvrir`);
  await tel.waitForSelector("#n-tel-calque .n-page");
  await att(500);
  const outilsT = await tel.evaluate(() => [...document.querySelectorAll(".n-page-outils button")].map((b) => b.getAttribute("aria-label")));
  cas("repos : le micro au bout de la barre de la note", outilsT.join("|") === "Ajouter une case à cocher|Lier un bien ou un client|Dicter");
  await P.capture("dictee-iphone-1-repos");
  await tel.tap('[data-a="n-menu"]');
  cas("« Dicter » reste aussi dans le menu de la note", await tel.locator('.n-menu [data-a="n-dicter"]', { hasText: "Dicter" }).count() === 1);
  await tel.tap(".n-menu-fond");
  await tel.tap(".n-page-editer");
  await att(300);
  cas("le clavier est là avant la dictée", await tel.evaluate(() => document.activeElement && document.activeElement.id === "n-texte"));
  await tel.tap('.n-page-outils [data-a="n-dicter"]');
  cas("écoute : « Arrêter la dictée » avec le minuteur", await P.attendreEcoute() && /^Arrêter la dictée\|0:0\d$/.test(await P.etat()));
  cas("le clavier se ferme pendant la dictée (décision 51)", await tel.evaluate(() => document.activeElement.id !== "n-texte" && document.getElementById("n-texte").readOnly));
  cas("le micro reste dans la barre de la note", await tel.locator(".n-page-outils .n-acc-on").count() === 1);
  await P.ws(() => { __ws.at(-1).fige("euh rappeler Marion Dubois jeudi"); __ws.at(-1).partiel("pour la villa"); });
  await att(100);
  cas("le texte s'écrit en direct, le provisoire en gris", (await P.vue()).texte === CORPS + "\neuh rappeler Marion Dubois jeudi pour la villa" && (await P.vue()).gris === "pour la villa");
  cas("rien d'autre ne dit « j'écoute »", !(await tel.evaluate(() => /écoute/i.test(document.getElementById("n-tel-calque").innerText))));
  await P.capture("dictee-iphone-3-ecoute");
  SOCLE.delaiPropre = 800;
  await tel.tap('[data-a="n-dicter-stop"]');
  await tel.waitForSelector(".n-dictee-haut .n-puce-d", { timeout: 3000 }).catch(() => {});
  cas("mise au propre : la puce en haut de la note", await tel.locator(".n-dictee-haut .n-puce-d", { hasText: "Mise au propre" }).count() === 1);
  await P.capture("dictee-iphone-4-mise-au-propre");
  SOCLE.delaiPropre = 0;
  cas("texte posé, « Annuler »", await P.toastVu("Texte remis au propre") && (await tel.evaluate(() => document.getElementById("n-texte").value)).endsWith("Rappeler Marion Dubois jeudi pour la villa."));
  cas("« Annuler » du toast fait 44 px de haut au moins", (await P.boutonToast()) >= 44);
  cas("le toast de la dictée s'arrondit à 16 px, comme la toile", await tel.evaluate(() => getComputedStyle(document.getElementById("n-toast")).borderTopLeftRadius) === "16px");
  cas("le clavier ne revient pas tout seul", await tel.evaluate(() => document.activeElement.id !== "n-texte"));
  await P.capture("dictee-iphone-5-texte-pose");

  // L'échec sur l'iPhone.
  SOCLE.propre = "panne";
  await tel.tap('.n-page-outils [data-a="n-dicter"]'); await P.attendreEcoute();
  await P.ws(() => __ws.at(-1).fige("euh rien ne passe"));
  await tel.tap('[data-a="n-dicter-stop"]');
  await tel.waitForSelector(".n-choix-d", { timeout: 6000 }).catch(() => {});
  const hauteurs = await tel.evaluate(() => [...document.querySelectorAll(".n-choix-d button")].map((b) => Math.round(b.getBoundingClientRect().height)));
  cas("échec : « Non enregistrée » au-dessus du texte, le choix dessous, en 44 px", await tel.locator(".n-dictee-puce .n-puce-d", { hasText: "Non enregistrée" }).count() === 1 && hauteurs.length === 3 && hauteurs.every((x) => x >= 44));
  const mt = await tel.evaluate(() => { const d = document.querySelector(".n-page-date").getBoundingClientRect(), p = document.querySelector(".n-dictee-puce").getBoundingClientRect(), v = document.getElementById("n-dictee-vue").getBoundingClientRect(); return { date: Math.round(p.top - d.bottom), texte: Math.round(v.top - p.bottom) }; });
  cas("16 px entre la date et la puce, et entre la puce et le texte", mt.date === 16 && mt.texte === 16);
  if (mt.date !== 16 || mt.texte !== 16) console.log("       " + JSON.stringify(mt));
  await P.capture("dictee-iphone-10b-echec-choix");
  SOCLE.propre = "ok";
  await tel.tap('[data-a="n-dictee-reessayer"]');
  await P.toastVu("Texte remis au propre");

  // La dictée longue sur l'iPhone (390 x 844) : la dernière ligne, le gris compris, reste au-dessus de la barre des
  // outils ; après un échec, la puce et les trois choix arrivent à l'écran.
  const finT = () => tel.evaluate(() => {
    const f = document.querySelector("#n-dictee-vue .n-fin-d"), p = [...document.querySelectorAll("#n-dictee-vue .n-prov")].at(-1), o = document.querySelector(".n-page-outils").getBoundingClientRect(), h = document.querySelector(".n-page-haut").getBoundingClientRect();
    return { fin: f ? Math.round(f.getBoundingClientRect().bottom) : 0, gris: p ? Math.round(p.getBoundingClientRect().bottom) : 0, bas: Math.round(o.top), haut: Math.round(h.bottom), defile: document.querySelector(".n-page-defile").scrollTop };
  });
  await tel.tap('.n-page-outils [data-a="n-dicter"]'); await P.attendreEcoute();
  let pireT = 0, derniereT = null;
  for (let i = 1; i <= 24; i++) {
    await P.ws(([t, p]) => { __ws.at(-1).fige(t); __ws.at(-1).partiel(p); }, [`phrase numéro ${i} de la longue dictée sur la villa de Cologny`, "et le provisoire " + i]);
    await att(60);
    derniereT = await finT();
    pireT = Math.max(pireT, derniereT.fin - derniereT.bas, derniereT.gris - derniereT.bas);
  }
  cas(`iPhone 390 x 844 : pendant l'écoute, la dernière ligne et le gris restent au-dessus de la barre (dépassement le plus grand : ${pireT} px)`, pireT <= 0 && derniereT.fin > derniereT.haut && derniereT.defile > 0);
  await P.capture("dictee-iphone-12-longue");
  SOCLE.propre = "panne";
  await tel.tap('[data-a="n-dicter-stop"]');
  await tel.waitForSelector(".n-choix-d", { timeout: 8000 });
  await att(100);
  const choixT = await tel.evaluate(() => { const c = document.querySelector(".n-choix-d").getBoundingClientRect(), o = document.querySelector(".n-page-outils").getBoundingClientRect(), h = document.querySelector(".n-page-haut").getBoundingClientRect(); return { choix: Math.round(c.bottom), haut: Math.round(c.top), barre: Math.round(o.top), page: Math.round(h.bottom) }; });
  cas("iPhone : après un échec, les trois choix arrivent au-dessus de la barre", choixT.choix <= choixT.barre && choixT.haut >= choixT.page);
  if (!(choixT.choix <= choixT.barre)) console.log("       " + JSON.stringify(choixT));
  await P.capture("dictee-iphone-13-longue-echec");
  await tel.tap('[data-a="n-dictee-supprimer"]');
  SOCLE.propre = "ok";
  await P.attendreRepos();

  // L'arrière-plan : la gestion quittée pendant la dictée.
  await tel.tap('.n-page-outils [data-a="n-dicter"]'); await P.attendreEcoute();
  await P.ws(() => { __ws.at(-1).fige("euh dicté avant de partir"); });
  await tel.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await att(2500);
  await tel.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  cas("retour d'arrière-plan : la dictée arrêtée, le texte gardé, « Reprendre »", await P.toastVu("Dictée arrêtée en quittant la gestion. Le texte est gardé.") && (await P.toast()).endsWith("Reprendre")
    && (await tel.evaluate(() => document.getElementById("n-texte").value)).endsWith("Dicté avant de partir."));
  cas("« Reprendre » du toast fait 44 px de haut au moins", (await P.boutonToast()) >= 44);
  await P.capture("dictee-iphone-8-arriere-plan");

  // Le micro refusé sur l'iPhone.
  await tel.evaluate(() => { __refus = true; });
  await tel.tap('.n-page-outils [data-a="n-dicter"]');
  cas("micro refusé : le toast de l'iPhone, le micro barré", await P.toastVu("Le micro est bloqué. Autorisez-le dans Réglages, Safari.") && await tel.locator('.n-page-outils [aria-label="Micro bloqué"]').count() === 1);
  await P.capture("dictee-iphone-6-micro-refuse");
  await tel.evaluate(() => { __refus = false; });
  const petites = await tel.evaluate(() => [...document.querySelectorAll(".n-page-outils button")].filter((b) => { const r = b.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).length);
  cas("les commandes de la barre font 44 px au moins", petites === 0);
  cas("ni point médian, ni tiret long, ni nom de service", await sansSignes(tel));
  cas("rien ne déborde", !(await tel.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  await ctxT.close();
  cas("aucune erreur dans la page", !erreurs.length);
  if (erreurs.length) console.log(erreurs.join("\n"));
} catch (e) {
  echecs.push("parcours interrompu : " + e.message.split("\n")[0]);
  console.log("  ÉCHEC parcours interrompu : " + e.message.split("\n")[0]);
} finally {
  await navigateur.close();
  serveur.close();
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
