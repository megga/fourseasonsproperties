// Banc local de l'Apparence (pas un test) : la gestion servie sur http://localhost:48214 par le vrai worker, avec la
// fausse API GitHub et le faux R2 des essais (tests/gestion-faux.mjs). Deux comptes : un admin et un courtier.
// APPARENCE=0 sert la gestion telle que Greg la voit, module apparence coupé.
//
// Usage : node tests/banc-apparence.mjs   (PORT=48214 par défaut)
// Admin : admin@banc.test, courtier : courtier@banc.test, mot de passe : banc-apparence-2026 (comptes du banc seulement)

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { fauxD1, fauxGithub, fauxR2, fauxGemini, siteDeTest } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
const { indexAvecModules } = await import(pathToFileURL(path.join(SITE, "gestion", "modules.mjs")));
const { composer, lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));

const HOTE = "https://gestion.fourseasonsproperties.ch";
const MDP = "banc-apparence-2026";
const PORT = Number(process.env.PORT || 48214);
fauxGithub(RACINE);
fauxGemini();
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".mp4": "video/mp4", ".json": "application/json" };
const client = lireClient("fourseasons");
const MODULES = process.env.APPARENCE === "0" ? client.modules.filter((m) => m !== "apparence") : [...new Set([...client.modules, "apparence"])];
const copie = siteDeTest(SITE);
const { CLIENT, SITE: SITE_GENEVE } = composer({ ...client, modules: MODULES.filter((m) => !["alix-panneau", "envoi-match"].includes(m)) }, "geneve");
fs.writeFileSync(path.join(copie, "site.mjs"), `export const CLIENT = ${JSON.stringify(CLIENT)};\nexport const SITE = ${JSON.stringify(SITE_GENEVE)};\n`);
const worker = (await import(pathToFileURL(path.join(copie, "_worker.js")))).default;
process.on("exit", () => fs.rmSync(copie, { recursive: true, force: true }));
process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));

const env = {
  GESTION_COMPTES: JSON.stringify([
    { courtier: "gregory-lyonnet", email: "admin@banc.test", role: "admin", hash: await fabriquerHash(MDP) },
    { courtier: "claire-moret", email: "courtier@banc.test", role: "courtier", hash: await fabriquerHash(MDP) },
  ]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30), PHOTOS: fauxR2(), RECHERCHES: await fauxD1(),
  ACCES_SECRET: "a".repeat(40), COMPTEURS: await fauxD1(),
  ASSETS: {
    fetch(requete) {
      let p = decodeURIComponent(new URL(requete.url).pathname);
      if (p.endsWith("/")) p += "index.html";
      const f = path.join(SITE, p);
      if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response("absent", { status: 404 });
      // index.html relu à chaque fois, comme le déploiement l'écrit (scripts/site-config.mjs).
      const corps = p === "/gestion/index.html" ? indexAvecModules(fs.readFileSync(f, "utf8"), MODULES) : fs.readFileSync(f);
      return new Response(corps, { headers: { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" } });
    },
  },
};

http.createServer(async (req, res) => {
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
}).listen(PORT, "127.0.0.1", () => console.log(`banc : http://localhost:${PORT}/gestion/connexion (modules : ${MODULES.join(", ")})`));
