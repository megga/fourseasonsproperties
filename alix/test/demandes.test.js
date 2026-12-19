import { test } from "node:test";
import assert from "node:assert/strict";
import {
  contexteDemandes, destinataires, lireDemande, livrerDemande, messagesDemande, numeroInternational,
  preparerReponse, routeDemande, slugDeChemin, variablesModele,
} from "../src/demandes.js";
import { recevoir } from "../src/entree.js";
import { lireEntrants } from "../src/meta.js";

const CLE = "k".repeat(40);
const ENV = (extra = {}) => ({
  ANNONCES_COMPTES: JSON.stringify({ "+41791252627": "gl@fourseasonsgroup.ch", "+41790001111": "gl@fourseasonsgroup.ch" }),
  GESTION_ALIX_CLE: CLE, GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "jeton", META_NUMERO_ID: "N1", GRAPH: "v26.0",
  DEEPSEEK_API_KEY: "ds", MODELE: "deepseek-chat", CONVERSATIONS: conversations(), ...extra,
});
function conversations() {
  const recues = [];
  return { recues, idFromName: (n) => n, get: (id) => ({ demande: async (item) => recues.push([id, item]) }) };
}
const COURTIERS = [
  { slug: "gregory-lyonnet", nom: "Grégory Lyonnet", telephone: "+41 79 125 26 27" },
  { slug: "lea-frossard", nom: "Léa Frossard", telephone: "" },
];
const RESUME = {
  moi: { courtier: "gregory-lyonnet", role: "admin" }, courtiers: COURTIERS,
  annonces: [
    { slug: "cologny-villa", titre: "Villa avec vue", localite: "Cologny", courtier: "gregory-lyonnet" },
    { slug: "geneve-attique", titre: "Attique", localite: "Genève", courtier: "lea-frossard", offMarket: true },
  ],
};
const DEMANDE = { nom: "Jeanne Martin", email: "jeanne@exemple.ch", telephone: "079 123 45 67", chemin: "/property/cologny-villa", langue: "fr", recue: new Date().toISOString(), cle: "demandes/2026-11-13/2026-11-13T09-00-00-000Z-ab12cd34.json" };

function reseau({ deepseek = "Bonjour Jeanne Martin, merci de votre intérêt pour la villa avec vue à Cologny — quand puis-je vous appeler ?\n\nBien à vous,\nGrégory Lyonnet\nFour Seasons Properties" } = {}) {
  const requetes = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    requetes.push({ url: u, methode: o.method || "GET", entetes: o.headers || {}, corps: o.body });
    if (u === "https://api.deepseek.com/chat/completions") {
      return deepseek == null ? new Response("panne", { status: 500 }) : Response.json({ choices: [{ message: { content: deepseek } }] });
    }
    if (u.startsWith("https://graph.facebook.com/")) return Response.json({ messages: [{ id: "wamid" }] });
    const chemin = u.replace("https://fourseasonsproperties.ch/api/gestion", "");
    if (chemin === "/resume") return Response.json(RESUME);
    if (chemin === "/annonces/cologny-villa") return Response.json({ annonce: { slug: "cologny-villa", en: { titre: "Villa with a view" } } });
    return Response.json({ erreur: "Introuvable." }, { status: 404 });
  };
  return requetes;
}
const appel = (corps, cle = CLE, env = ENV()) =>
  routeDemande(new Request("https://fourseasons-alix/demande", { method: "POST", headers: { authorization: `Bearer ${cle}` }, body: JSON.stringify(corps) }), env);

test("le slug d'une fiche, en français comme en anglais", () => {
  assert.equal(slugDeChemin("/property/cologny-villa"), "cologny-villa");
  assert.equal(slugDeChemin("/en/property/cologny-villa.html"), "cologny-villa");
  assert.equal(slugDeChemin("/"), null);
  assert.equal(slugDeChemin("/property/../gestion"), null);
});

test("un numéro du visiteur devient un lien wa.me, s'il est lisible", () => {
  assert.equal(numeroInternational("079 123 45 67"), "41791234567");
  assert.equal(numeroInternational("+33 6 12 34 56 78"), "33612345678");
  assert.equal(numeroInternational("0033 6 12 34 56 78"), "33612345678");
  assert.equal(numeroInternational("12 34"), null);
  assert.equal(numeroInternational(""), null);
});

test("une demande illisible est refusée", () => {
  assert.equal(lireDemande({ ...DEMANDE, email: "pas une adresse" }), null);
  assert.equal(lireDemande({ ...DEMANDE, nom: "" }), null);
  assert.equal(lireDemande({ ...DEMANDE, recue: "hier" }), null);
  assert.equal(lireDemande(DEMANDE).id, "2026-11-13T09-00-00-000Z-ab12cd34");
});

test("le courtier du bien s'il est joignable, sinon les courtiers joignables ; jamais Julien", () => {
  const env = ENV();
  const pour = (slug) => destinataires(env, COURTIERS, RESUME.annonces.find((a) => a.slug === slug)).map((d) => d.numero);
  assert.deepEqual(pour("cologny-villa"), ["+41791252627"]);
  assert.deepEqual(pour("geneve-attique"), ["+41791252627"]);
  assert.deepEqual(destinataires(env, COURTIERS, null).map((d) => d.numero), ["+41791252627"]);
  assert.deepEqual(destinataires(ENV({ ANNONCES_COMPTES: JSON.stringify({ "+41790001111": "gl@fourseasonsgroup.ch" }) }), COURTIERS, null), []);
});

test("la route n'ouvre qu'avec la clé partagée avec le site", async () => {
  reseau();
  assert.equal((await appel(DEMANDE, "mauvaise-cle".repeat(4))).status, 401);
  assert.equal((await appel(DEMANDE, "")).status, 401);
  assert.equal((await appel({ ...DEMANDE, email: "x" })).status, 400);
  assert.equal((await routeDemande(new Request("https://fourseasons-alix/demande"), ENV())).status, 405);
  // Par l'entrée du Worker aussi.
  const r = await recevoir(new Request("https://fourseasons-alix/demande", { method: "POST", headers: { authorization: "Bearer x" }, body: "{}" }), ENV());
  assert.equal(r.status, 401);
});

test("la demande part à la conversation du courtier, avec la réponse rédigée, sans tiret long", async () => {
  const requetes = reseau();
  const env = ENV();
  const r = await appel(DEMANDE, CLE, env);
  assert.equal(r.status, 202);
  assert.equal(env.CONVERSATIONS.recues.length, 1);
  const [numero, item] = env.CONVERSATIONS.recues[0];
  assert.equal(numero, "+41791252627");
  assert.equal(item.bien, "« Villa avec vue », Cologny");
  assert.equal(item.nom, "Jeanne Martin");
  assert.doesNotMatch(item.reponse, /[—–·]/);
  assert.match(item.reponse, /Grégory Lyonnet/);
  // Les appels à la gestion portent la clé et le compte d'Alix.
  const resume = requetes.find((q) => q.url.endsWith("/api/gestion/resume"));
  assert.equal(resume.entetes.authorization, "Bearer " + CLE);
  assert.equal(resume.entetes["x-gestion-compte"], "gl@fourseasonsgroup.ch");
});

test("une demande en anglais nomme le bien par son titre anglais ; le courtier lit le titre français", async () => {
  const requetes = reseau();
  const env = ENV();
  await appel({ ...DEMANDE, langue: "en", chemin: "/en/property/cologny-villa" }, CLE, env);
  const [, item] = env.CONVERSATIONS.recues[0];
  assert.equal(item.bien, "« Villa avec vue », Cologny");
  const consigne = JSON.parse(JSON.parse(requetes.find((q) => q.url.includes("deepseek")).corps).messages[1].content);
  assert.equal(consigne.bien.titre, "Villa with a view");
  assert.equal(consigne.langue, "anglais");
});

test("DeepSeek en panne : la réponse par défaut, signée du courtier, sans rien affirmer du bien", async () => {
  reseau({ deepseek: null });
  const t = await preparerReponse(ENV(), lireDemande(DEMANDE), { titre: "Villa avec vue", localite: "Cologny" }, "Grégory Lyonnet");
  assert.match(t, /^Bonjour Jeanne Martin,/);
  assert.match(t, /« Villa avec vue » à Cologny/);
  assert.match(t, /Grégory Lyonnet\nFour Seasons Properties$/);
  const en = await preparerReponse(ENV(), lireDemande({ ...DEMANDE, langue: "en" }), null, "Grégory Lyonnet");
  assert.match(en, /^Dear Jeanne Martin,/);
});

test("le courtier reçoit la demande, puis la réponse prête, avec le lien WhatsApp du visiteur", () => {
  const item = { ...lireDemande(DEMANDE), bien: "« Villa avec vue », Cologny", reponse: "Bonjour Jeanne,\nÀ bientôt." };
  const [demande, reponse] = messagesDemande(item);
  assert.match(demande, /^Demande d'information sur « Villa avec vue », Cologny\.\nJeanne Martin\njeanne@exemple\.ch\n079 123 45 67\n/);
  assert.match(demande, /https:\/\/wa\.me\/41791234567\?text=Bonjour%20Jeanne%2C%0A%C3%80%20bient%C3%B4t\./);
  assert.doesNotMatch(demande, /Reçue/);
  assert.equal(reponse, item.reponse);
  const sansTel = messagesDemande({ ...item, telephone: "", recue: "2026-11-01T10:00:00Z" })[0];
  assert.match(sansTel, /À envoyer par e-mail\./);
  assert.match(sansTel, /Reçue .*2026/);
});

test("les variables du modèle : une ligne chacune, jamais vides", () => {
  const v = variablesModele({ bien: "« Villa »,\nCologny", nom: "Jeanne", email: "j@x.ch", telephone: "" });
  assert.deepEqual(v, ["« Villa », Cologny", "Jeanne", "j@x.ch", "non indiqué"]);
  assert.equal(variablesModele({ nom: "J", email: "j@x.ch" })[0], "le site");
});

test("conversation ouverte : deux messages libres ; fermée : le modèle et son bouton ; sans modèle : en attente", async () => {
  const item = { ...lireDemande(DEMANDE), bien: "« Villa avec vue », Cologny", reponse: "Bonjour." };
  let requetes = reseau();
  assert.equal(await livrerDemande(ENV(), "+41791252627", item, true), "livree");
  assert.equal(requetes.length, 2);
  assert.equal(JSON.parse(requetes[0].corps).type, "text");
  assert.equal(JSON.parse(requetes[1].corps).text.body, "Bonjour.");

  requetes = reseau();
  assert.equal(await livrerDemande(ENV({ MODELE_DEMANDE: "fsp_demande_information" }), "+41791252627", item, false), "modele");
  const modele = JSON.parse(requetes[0].corps);
  assert.equal(modele.type, "template");
  assert.equal(modele.to, "41791252627");
  assert.equal(modele.template.name, "fsp_demande_information");
  assert.equal(modele.template.language.code, "fr");
  assert.deepEqual(modele.template.components[0].parameters.map((p) => p.text), ["« Villa avec vue », Cologny", "Jeanne Martin", "jeanne@exemple.ch", "079 123 45 67"]);
  assert.equal(modele.template.components[1].parameters[0].payload, "demande:" + item.id);

  requetes = reseau();
  assert.equal(await livrerDemande(ENV(), "+41791252627", item, false), "attente");
  assert.equal(requetes.length, 0);
});

test("un modèle que Meta refuse (en revue, rejeté) : la demande attend", async () => {
  const item = { ...lireDemande(DEMANDE), bien: "« Villa avec vue », Cologny", reponse: "Bonjour." };
  const requetes = reseau();
  const avant = globalThis.fetch;
  globalThis.fetch = async (url, o) => (String(url).startsWith("https://graph.facebook.com/") ? (requetes.push(url), Response.json({ error: { message: "Template not approved" } }, { status: 400 })) : avant(url, o));
  assert.equal(await livrerDemande(ENV({ MODELE_DEMANDE: "fsp_demande_information" }), "+41791252627", item, false), "attente");
  assert.equal(requetes.length, 1);
});

test("le bouton « Voir la réponse » d'un modèle revient avec sa charge", () => {
  const evenement = { object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "N1" }, messages: [
    { from: "41791252627", id: "b1", type: "button", button: { text: "Voir la réponse", payload: "demande:abc" }, timestamp: "1" },
  ] } }] }] };
  const [m] = lireEntrants(evenement, "N1");
  assert.equal(m.bouton, "demande:abc");
  assert.equal(m.texte, "Voir la réponse");
});

test("Alix sait quelles demandes sont arrivées ces derniers jours", () => {
  const recente = { ...lireDemande(DEMANDE), bien: "« Villa avec vue », Cologny" };
  const vieille = { ...recente, nom: "Ancien", recue: "2020-01-01T00:00:00Z" };
  const c = contexteDemandes([vieille, recente]);
  assert.match(c, /Jeanne Martin \(jeanne@exemple\.ch, 079 123 45 67\), « Villa avec vue », Cologny, en français/);
  assert.doesNotMatch(c, /Ancien/);
  assert.equal(contexteDemandes([]), "");
});
