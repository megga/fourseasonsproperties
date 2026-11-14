// La phase 2 des partenaires de Greg : les recherches gardées et l'effet
// réseau (« Marc et Sophie avaient un client pour ça »), et les règles par
// partenaire (« pour Marc, toujours la fiche »).
import { test } from "node:test";
import assert from "node:assert/strict";

import { espace } from "./bouchons/espaces.js";
import { Conversation } from "../src/conversation.js";
import { ConversationPartenaire, contextePartenaire, resultatPourPartenaire } from "../src/partenaires/conversation.js";
import { Partenaires, GARDE_RECHERCHE } from "../src/partenaires/registre.js";
import { criteresDe, retenable, parametresVitrine } from "../src/partenaires/vitrine.js";
import { outilPartenaires } from "../src/partenaires/greg.js";
import { recevoir } from "../src/entree.js";

const GREG = "+41791252627";
const MARC = "+41795550101";
const SOPHIE = "+41795550303";
const CLE = "k".repeat(40);
const BIEN = { reference: "AB2C-D3EF", type: "Villa", famille: "maison", transaction: "vente", commune: "Cologny", chambres: 5, pieces: 9, surface: 500, terrain: 2000, atouts: ["Piscine"], offMarket: false };
const COURTIER = { nom: "Grégory Lyonnet", telephone: "+41 79 125 26 27" };

function banc({ correspondances = [], vitrine = { courtier: COURTIER, communes: ["Cologny"], total: 1, biens: [BIEN] } } = {}) {
  const env = {
    ANNONCES_COMPTES: JSON.stringify({ [GREG]: "gl@fourseasonsgroup.ch" }),
    GESTION_ALIX_CLE: CLE, GESTION_URL: "https://fourseasonsproperties.ch", META_TOKEN: "j", META_NUMERO_ID: "N1",
    META_APP_SECRET: "secret", GRAPH: "v26.0", NUMERO_DEDIE: "oui", MODELE: "deepseek-flash", DEEPSEEK_API_KEY: "d",
  };
  env.CONVERSATIONS = espace(Conversation, env);
  env.CONVERSATIONS_PARTENAIRES = espace(ConversationPartenaire, env);
  env.PARTENAIRES = espace(Partenaires, env);
  const b = { env, envoyes: [], gestion: [], corps: [] };
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.startsWith("https://graph.facebook.com/")) {
      const corps = JSON.parse(o.body);
      if (!corps.status) b.envoyes.push(corps);
      return Response.json({});
    }
    if (u.includes("/api/gestion/")) {
      const route = u.replace(/^.*\/api\/gestion/, "");
      b.gestion.push(route);
      if (route.startsWith("/vitrine/correspondances")) {
        b.corps.push(JSON.parse(o.body));
        return Response.json({ courtier: COURTIER, biens: { [BIEN.reference]: BIEN }, correspondances });
      }
      if (route.startsWith("/vitrine")) return Response.json(vitrine);
      return Response.json({ erreur: "interdit dans ce test" }, { status: 500 });
    }
    if (u.includes("deepseek")) return Response.json({ choices: [{ message: { content: "Voilà." } }] });
    return Response.json({}, { status: 404 });
  };
  b.registre = env.PARTENAIRES.get("registre");
  b.greg = () => env.CONVERSATIONS.get(GREG);
  b.partenaire = (n) => env.CONVERSATIONS_PARTENAIRES.get(n);
  return b;
}
const texteDe = (c) => c.text?.body ?? c.interactive?.body?.text ?? "";
const RECHERCHE = criteresDe({ type: "maison", transaction: "vente", communes: ["Cologny", "Vandœuvres"], budget: 9000000, devise: "CHF" });

test("une recherche se garde si elle a deux critères au moins ; la même, refaite, est rafraîchie", async () => {
  assert.equal(retenable(RECHERCHE), true);
  assert.equal(retenable(criteresDe({ transaction: "vente", type: "maison" })), false);
  assert.equal(retenable(criteresDe({ reference: "AB2C-D3EF", type: "maison", budget: 1 })), false);
  assert.deepEqual(parametresVitrine(RECHERCHE), { transaction: "vente", budget: "9000000", devise: "CHF", types: "maison", communes: "Cologny,Vandœuvres" });
  const { registre } = banc();
  await registre.ajouter({ numero: MARC, nom: "Marc Dupont", par: GREG });
  const t = Date.now();
  const id = await registre.retenirRecherche(MARC, RECHERCHE, "une maison à vendre, Cologny ou Vandœuvres", t - 1000);
  assert.equal(await registre.retenirRecherche(MARC, RECHERCHE, "une maison à vendre, Cologny ou Vandœuvres", t), id);
  const [r] = await registre.recherchesActives();
  assert.equal(r.id, id);
  assert.equal(r.derniere, t);
  assert.deepEqual(r.criteres, RECHERCHE);
});

test("les recherches closes, vieilles de trois mois ou d'un partenaire retiré ne sont plus suivies", async () => {
  const { registre } = banc();
  await registre.ajouter({ numero: MARC, nom: "Marc Dupont", par: GREG });
  await registre.ajouter({ numero: SOPHIE, nom: "Sophie Bernard", par: GREG });
  const close = await registre.retenirRecherche(MARC, RECHERCHE, "a");
  await registre.retenirRecherche(MARC, RECHERCHE, "b", Date.now() - GARDE_RECHERCHE - 1000);
  await registre.retenirRecherche(SOPHIE, RECHERCHE, "c");
  assert.equal((await registre.clore(close)).resume, "a");
  assert.equal(await registre.clore(close), null);
  assert.deepEqual((await registre.recherchesActives()).map((r) => r.resume), ["c"]);
  await registre.retirer(SOPHIE);
  assert.deepEqual(await registre.recherchesActives(), []);
});

test("le site signale un bien : la clé est exigée, et la recherche des correspondances est planifiée", async () => {
  const b = banc();
  const appel = (cle, corps = { reference: BIEN.reference }) => recevoir(new Request("https://fourseasons-alix/bien", { method: "POST", headers: { authorization: `Bearer ${cle}` }, body: JSON.stringify(corps) }), b.env);
  assert.equal((await appel("x".repeat(40))).status, 401);
  assert.equal((await appel(CLE, {})).status, 400);
  assert.equal((await appel(CLE)).status, 202);
  assert.deepEqual(b.registre.taches.map((t) => [t.callback, t.payload]), [["chercherCorrespondances", { reference: BIEN.reference }]]);
});

test("effet réseau : Marc et Sophie avaient un client pour ça ; une demande chacun, chez Greg, une seule fois", async () => {
  const b = banc({ correspondances: [{ recherche: "?", reference: BIEN.reference }] });
  await b.registre.ajouter({ numero: MARC, nom: "Marc Dupont", agence: "Riviera", par: GREG });
  await b.registre.ajouter({ numero: SOPHIE, nom: "Sophie Bernard", par: GREG });
  const rm = await b.registre.retenirRecherche(MARC, RECHERCHE, "une maison à vendre, Cologny ou Vandœuvres, budget CHF 9’000’000");
  const rm2 = await b.registre.retenirRecherche(MARC, RECHERCHE, "une autre recherche de Marc");
  const rs = await b.registre.retenirRecherche(SOPHIE, RECHERCHE, "une maison à vendre, Cologny");
  // Le site répond que les trois recherches servent le bien.
  globalThis.fetch = ((avant) => async (url, o) => {
    if (String(url).includes("/vitrine/correspondances")) {
      b.corps.push(JSON.parse(o.body));
      return Response.json({ courtier: COURTIER, biens: { [BIEN.reference]: BIEN }, correspondances: [rm, rm2, rs].map((recherche) => ({ recherche, reference: BIEN.reference })) });
    }
    return avant(url, o);
  })(globalThis.fetch);
  await b.greg().deposer({ id: "g0", de: GREG, texte: "Bonjour", envoye: Date.now() });
  b.greg().taches = [];
  await b.registre.signalerBien(BIEN.reference);
  await b.registre.lancer();
  assert.deepEqual(b.corps[0].parmi, [BIEN.reference]);
  assert.deepEqual(b.corps[0].recherches.map((r) => r.id).sort(), [rm, rm2, rs].sort());
  assert.ok(b.corps[0].recherches.every((r) => !("prix" in r) && r.types === "maison"));
  const listes = b.envoyes.filter((e) => e.to === GREG.slice(1) && e.type === "interactive");
  assert.equal(listes.length, 2, "une liste par partenaire, même avec deux recherches");
  assert.match(texteDe(listes[0]), /^\*Marc Dupont \(Riviera\) avait un client pour ça\*\n\n\*Sa recherche du [^*]*\*\nUne maison à vendre, Cologny ou Vandœuvres, budget CHF 9’000’000\.\n\n\*Bien qui vient d'entrer en ligne\*\n\*AB2C-D3EF\*\nVilla à vendre, Cologny.*\n\nQue puis-je lui transmettre \?$/s);
  assert.match(texteDe(listes[1]), /^\*Sophie Bernard avait un client pour ça\*/);
  // Le même bien signalé de nouveau (masqué puis remis, par exemple) : rien de plus.
  await b.registre.signalerBien(BIEN.reference);
  await b.registre.lancer();
  assert.equal(b.envoyes.filter((e) => e.to === GREG.slice(1) && e.type === "interactive").length, 2);
});

test("règle : « pour Marc, toujours quelques lignes » ; Greg n'est plus sollicité, il reçoit la note", async () => {
  const b = banc();
  await b.registre.ajouter({ numero: MARC, nom: "Marc Dupont", par: GREG });
  const qui = { numero: GREG, compte: "gl@fourseasonsgroup.ch" };
  assert.match(await outilPartenaires(b.env, "regle_partenaire", { qui: "Marc", regle: "lignes" }, qui), /^Règle pour Marc Dupont : toujours quelques lignes\./);
  assert.match(await outilPartenaires(b.env, "lister_partenaires", {}, qui), /\(règle : toujours quelques lignes\)/);
  await b.greg().deposer({ id: "g0", de: GREG, texte: "Bonjour", envoye: Date.now() });
  b.greg().taches = [];
  await b.partenaire(MARC).deposer({ id: "m0", de: MARC, texte: "Bonjour", envoye: Date.now() });
  b.partenaire(MARC).taches = [];
  const id = await b.registre.creerDemande({ partenaire: MARC, courtier: GREG, compte: "gl@fourseasonsgroup.ch", recherche: "la référence AB2C-D3EF", biens: [BIEN] });
  assert.equal(await b.greg().demandePartenaire(id, GREG), "regle");
  const [aMarc, aGreg] = b.envoyes;
  assert.equal(aMarc.to, MARC.slice(1));
  assert.match(texteDe(aMarc), /^Greg vous transmet quelques lignes sur la référence AB2C-D3EF :\nVilla à vendre, Cologny/);
  assert.equal(aGreg.to, GREG.slice(1));
  assert.equal(aGreg.type, "text");
  assert.equal(texteDe(aGreg), "*Marc Dupont demande une référence*\n\n*Bien*\n*AB2C-D3EF*\nVilla à vendre, Cologny, 5 chambres, 500 m², terrain 2’000 m².\n\n*Ta règle pour Marc Dupont*\nToujours quelques lignes.\n\nEnvoyé : quelques lignes, pour la référence AB2C-D3EF.");
  assert.equal((await b.registre.demande(id)).propositions[0].etat, "livree");
  // « Demande-moi de nouveau » : la liste revient.
  assert.match(await outilPartenaires(b.env, "regle_partenaire", { qui: "marc", regle: "demander" }, qui), /^Plus de règle pour Marc Dupont/);
  const id2 = await b.registre.creerDemande({ partenaire: MARC, courtier: GREG, compte: "gl@fourseasonsgroup.ch", recherche: "la référence AB2C-D3EF", biens: [BIEN] });
  assert.equal(await b.greg().demandePartenaire(id2, GREG), "notifiee");
  assert.equal(b.envoyes.at(-1).type, "interactive");
});

test("règle, Greg hors des 24 heures : la note attend son prochain message, l'envoi part quand même", async () => {
  const b = banc();
  await b.registre.ajouter({ numero: MARC, nom: "Marc Dupont", par: GREG });
  await b.registre.definirRegle(MARC, "lignes");
  await b.partenaire(MARC).deposer({ id: "m0", de: MARC, texte: "Bonjour", envoye: Date.now() });
  b.partenaire(MARC).taches = [];
  const id = await b.registre.creerDemande({ partenaire: MARC, courtier: GREG, compte: "gl@fourseasonsgroup.ch", recherche: "la référence AB2C-D3EF", biens: [BIEN] });
  assert.equal(await b.greg().demandePartenaire(id, GREG), "regle");
  assert.deepEqual(b.envoyes.map((e) => e.to), [MARC.slice(1)]);
  await b.greg().deposer({ id: "g1", de: GREG, texte: "Bonjour", envoye: Date.now() });
  await b.greg().lancer();
  assert.match(texteDe(b.envoyes[1]), /^\*Marc Dupont demande une référence\*[\s\S]*\*AB2C-D3EF\*/);
  assert.equal(b.envoyes[1].to, GREG.slice(1));
});

test("Greg liste et clôt les recherches gardées", async () => {
  const b = banc();
  await b.registre.ajouter({ numero: MARC, nom: "Marc Dupont", par: GREG });
  const id = await b.registre.retenirRecherche(MARC, RECHERCHE, "une maison à vendre, Cologny");
  const qui = { numero: GREG, compte: "gl@fourseasonsgroup.ch" };
  assert.match(await outilPartenaires(b.env, "recherches_partenaires", {}, qui), new RegExp(`^1 recherche\\(s\\) gardée\\(s\\).*\\n${id} \\| Marc Dupont \\| une maison à vendre, Cologny \\| `));
  assert.match(await outilPartenaires(b.env, "recherches_partenaires", { qui: "Sophie" }, qui), /^Aucune recherche/);
  assert.equal(await outilPartenaires(b.env, "clore_recherche", { id }, qui), "Recherche close : Marc Dupont, une maison à vendre, Cologny. Plus aucun bien ne lui sera signalé.");
  assert.match(await outilPartenaires(b.env, "clore_recherche", { id }, qui), /^Pas de recherche en cours/);
});

test("le partenaire sait sa règle et ses recherches gardées ; l'outil le dit", () => {
  const t = contextePartenaire({ nom: "Marc Dupont", regle: "partenaire" }, [], new Date("2026-11-12T10:00:00Z"), [{ resume: "une maison à vendre, Cologny", derniere: Date.parse("2026-11-10T10:00:00Z") }]);
  assert.match(t, /Règle de Greg pour lui : la fiche de chaque bien qui correspond lui part d'office\./);
  assert.match(t, /Recherches de ses clients gardées : une maison à vendre, Cologny \(depuis le 10 novembre\)\./);
  assert.match(resultatPourPartenaire({}, { biens: [BIEN] }, "lignes"), /Selon la règle de Greg pour ce partenaire, quelques lignes sur chaque bien qui correspond lui partent juste après ta réponse : dis-le\.$/);
});
