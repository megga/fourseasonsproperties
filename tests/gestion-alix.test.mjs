// La page « Alix » de la gestion (Greg, 16.11.2026) : le journal des conversations, lu sur le socle MEGGA.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const { alixRoute, relevantDAlix } = await import(pathToFileURL(path.join(ICI, "..", "templates", "myproperties", "gestion", "alix.mjs")));

let ok = 0, ko = 0;
function cas(nom, vrai) { if (vrai) { ok++; console.log("  ok   " + nom); } else { ko++; console.log("  ÉCHEC " + nom); } }

const CLE = "c".repeat(40);
const ENV = { SOCLE_URL: "https://porte.essai.workers.dev/", SOCLE_SITE_CLE: CLE };
const ADMIN = { courtier: "gregory-lyonnet", role: "admin" };
const req = (q = "") => new Request("https://gestion.fourseasonsproperties.ch/api/gestion/alix/journal" + q);
const appels = [];
const socle = (statut = 200, corps = null) => async (url, o) => {
  appels.push({ url, auth: o.headers.authorization });
  return new Response(JSON.stringify(corps ?? { periode: "aujourd'hui", total: 1, personnes: [
    { personne: "+41790000031", nom: "Marion", role: "visiteur", dernier: 1794860000, messages: 2, secret: "x",
      extraits: [{ quand: 1794859000, sens: "recu", texte: "Un appartement à Champel" }, { quand: 1794859100, sens: "autre", texte: "Votre budget ?" }] }] }), { status: statut });
};

console.log("La page Alix");
cas("la route", relevantDAlix("/alix/journal") && !relevantDAlix("/alix"));
let r = await alixRoute(req("?jours=7&qui=Marion"), ENV, "/alix/journal", ADMIN, socle());
const j = await r.json();
cas("lu sur la porte, avec la clé du site, sans rien garder", r.status === 200 && r.headers.get("cache-control") === "no-store"
  && appels[0].url === "https://porte.essai.workers.dev/site/four-seasons-properties/journal?jours=7&qui=Marion" && appels[0].auth === `Bearer ${CLE}`);
cas("rendu tel quel, borné : rien de plus que les champs attendus", j.total === 1 && j.personnes[0].nom === "Marion" && !("secret" in j.personnes[0])
  && j.personnes[0].extraits[1].sens === "recu" && j.personnes[0].extraits.length === 2);
await alixRoute(req("?jours=365"), { ...ENV, SOCLE_CLIENT: "autre-agence" }, "/alix/journal", ADMIN, socle());
cas("une période inconnue : aujourd'hui ; le client se règle", appels[1].url.endsWith("/site/autre-agence/journal?jours=1&qui="));
cas("un courtier : non", (await alixRoute(req(), ENV, "/alix/journal", { courtier: "lea", role: "courtier" }, socle())).status === 403);
cas("Alix elle-même : non", (await alixRoute(req(), ENV, "/alix/journal", { ...ADMIN, via: "alix" }, socle())).status === 403);
// Le nom sur le socle : SOCLE_CLIENT, sinon alix.socle_client de client.json ; sans l'un ni l'autre, rien ne part.
const { socle: reglageDuSocle } = await import(pathToFileURL(path.join(ICI, "..", "templates", "myproperties", "gestion", "socle.mjs")));
cas("Four Seasons : alix.socle_client de site.mjs", reglageDuSocle(ENV)?.client === "four-seasons-properties");
cas("un client sans champ ni réglage n'envoie rien au socle", reglageDuSocle(ENV, { cle: "autre", alix: { service: "autre-alix" } }) === null
  && reglageDuSocle({ ...ENV, SOCLE_CLIENT: "autre" }, { cle: "autre", alix: {} })?.client === "autre");
cas("sans réglage : 503, rien n'est appelé", (await alixRoute(req(), {}, "/alix/journal", ADMIN, socle())).status === 503 && appels.length === 2);
cas("une adresse non https : refusée", (await alixRoute(req(), { ...ENV, SOCLE_URL: "http://porte" }, "/alix/journal", ADMIN, socle())).status === 503);
const refuse = await alixRoute(req(), ENV, "/alix/journal", ADMIN, socle(401, { erreur: "clé refusée" }));
const refuseJ = await refuse.json();
cas("la clé refusée par le socle : 502, dit simplement, sans nouvel essai", refuse.status === 502 && /clé du journal/.test(refuseJ.erreur) && !refuseJ.reessayer);
const panne = await alixRoute(req(), ENV, "/alix/journal", ADMIN, async () => { throw new Error("réseau"); });
cas("le socle injoignable : 502, la page réessaie", panne.status === 502 && (await panne.json()).reessayer === true);
// Alix endormie : le socle répond 503 « agent injoignable » le temps de la réveiller.
const endormie = await alixRoute(req(), ENV, "/alix/journal", ADMIN, socle(503, { erreur: "agent injoignable" }));
const endormieJ = await endormie.json();
cas("le socle en panne (5xx) : 502, la page réessaie", endormie.status === 502 && endormieJ.reessayer === true && endormieJ.erreur === "Alix ne répond pas. Réessayez dans un instant.");
cas("POST : introuvable", (await alixRoute(new Request("https://g/api/gestion/alix/journal", { method: "POST" }), ENV, "/alix/journal", ADMIN, socle())).status === 404);

// Un bien entré en ligne : au socle s'il est réglé, sinon à l'ancien Worker (liaison ALIX).
{
  const { signalerBien } = await import(pathToFileURL(path.join(ICI, "..", "templates", "myproperties", "gestion", "vitrine.mjs")));
  const vus = [], anciens = [];
  const avant = globalThis.fetch;
  globalThis.fetch = async (url, o) => (vus.push({ url: String(url), o }), new Response("{}", { status: 202 }));
  const ALIX = { fetch: async (url) => (anciens.push(url), new Response("ok", { status: 202 })) };
  await signalerBien({ ...ENV, ALIX, GESTION_ALIX_CLE: "k".repeat(40) }, { reference: "G8LR-2DW8", courtier: "gregory-lyonnet" });
  cas("un bien entré en ligne : au socle, avec la clé du site", vus.length === 1 && vus[0].url === "https://porte.essai.workers.dev/site/four-seasons-properties/bien"
    && JSON.parse(vus[0].o.body).reference === "G8LR-2DW8" && vus[0].o.headers.authorization === `Bearer ${CLE}` && anciens.length === 0);
  await signalerBien({ ALIX, GESTION_ALIX_CLE: "k".repeat(40) }, { reference: "G8LR-2DW8" });
  cas("sans socle réglé : l'ancien Worker, comme avant", anciens.length === 1 && vus.length === 1);
  await signalerBien({ ...ENV }, {});
  cas("sans référence : rien ne part", vus.length === 1);
  globalThis.fetch = avant;
}

console.log(`\n${ok} réussis, ${ko} échoués`);
if (ko) process.exit(1);

// La dictée en direct passe aussi par le socle : son essai est lancé d'ici, pour entrer dans npm test sans toucher à
// package.json (tests/gestion-dictee.test.mjs).
await import("./gestion-dictee.test.mjs");
