// L'export vers le socle de MEGGA (export.js) : en lecture seule, protégé.
import { test } from "node:test";
import assert from "node:assert/strict";
import { espace } from "./bouchons/espaces.js";
import { Conversation } from "../src/conversation.js";
import { Partenaires } from "../src/partenaires/registre.js";
import { Marche } from "../src/carnet.js";
import { Memoire } from "../src/memoire.js";
import { Regles } from "../src/regles.js";
import { recevoir } from "../src/entree.js";
import { releve } from "../src/carnet.js";
import { lireTables } from "../src/export.js";

const GREG = "+41791252627";
const CLE = "e".repeat(40);

function env(extra = {}) {
  const e = { ANNONCES_COMPTES: JSON.stringify({ [GREG]: "gl@fourseasonsgroup.ch" }), EXPORT_CLE: CLE, ...extra };
  e.CONVERSATIONS = espace(Conversation, e);
  e.PARTENAIRES = espace(Partenaires, e);
  e.MARCHE = espace(Marche, e);
  return e;
}
const demander = (e, cle = CLE, methode = "GET") => recevoir(new Request("https://fourseasons-alix/export", { method: methode, headers: { authorization: `Bearer ${cle}` } }), e);

test("l'export rend les souvenirs, les règles, le fil, le registre et le carnet", async () => {
  const e = env();
  const greg = e.CONVERSATIONS.get(GREG);
  await new Memoire(greg.sql.bind(greg), e).retenir("Les Martin cherchent une villa à Cologny, budget CHF 10 M", "client");
  new Regles(greg.sql.bind(greg)).apprendre({ texte: "Pour Marbella, toujours la vidéo d'abord", portee: "marbella" });
  await greg.ctx.storage.put("fil", { texte: "Greg attend la plaquette de la villa Olie.", date: 1 });
  await greg.ctx.storage.put("veilles", { v1: { recherche: "villa Cologny", frequence: "quotidienne", fin: 2, vus: [] } });
  const registre = e.PARTENAIRES.get("registre");
  await registre.ajouter({ numero: "+41795550101", nom: "Marc Dupont", famille: "Dupont", agence: "Riviera Immobilier", par: GREG });
  await registre.definirRegle("+41795550101", "lignes");
  await registre.bloquer({ numero: "+41780000000", nom: "spam", par: GREG });
  await e.MARCHE.get("carnet:gl@fourseasonsgroup.ch").noter(releve({ nature: "avis", lieu: "Cologny", type: "villa", devise: "CHF", prix_m2: 27000 }), GREG);

  const r = await demander(e);
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.format, 1);
  const [g] = d.gestionnaires;
  assert.equal(g.numero, GREG);
  assert.equal(g.compte, "gl@fourseasonsgroup.ch");
  assert.equal(g.souvenirs[0].texte, "Les Martin cherchent une villa à Cologny, budget CHF 10 M");
  assert.equal(g.regles[0].portee, "marbella");
  assert.equal(g.fil.texte, "Greg attend la plaquette de la villa Olie.");
  assert.equal(g.veilles.v1.recherche, "villa Cologny");
  assert.deepEqual(d.registre.partenaires.map((p) => [p.numero, p.nom, p.famille, p.agence]), [["+41795550101", "Marc Dupont", "Dupont", "Riviera Immobilier"]]);
  assert.deepEqual(d.registre.regles, [{ numero: "+41795550101", regle: "lignes" }]);
  assert.equal(d.registre.bloques[0].numero, "+41780000000");
  assert.equal(d.carnets["gl@fourseasonsgroup.ch"].releves[0].prix_m2, 27000);
});

test("l'export ne crée rien : une base vide le reste", async () => {
  const e = env();
  const greg = e.CONVERSATIONS.get(GREG);
  const d = await (await demander(e)).json();
  assert.deepEqual(d.gestionnaires[0].souvenirs, []);
  assert.deepEqual(greg.sql`SELECT name FROM sqlite_master WHERE type = 'table'`, []);
  assert.throws(() => lireTables(greg, ["souvenirs; DROP TABLE x"]), /table/);
});

test("sans clé, une mauvaise clé, une autre méthode : refusé", async () => {
  assert.equal((await demander(env({ EXPORT_CLE: "" }))).status, 404);
  assert.equal((await demander(env({ EXPORT_CLE: "court" }))).status, 404);
  assert.equal((await demander(env(), "f".repeat(40))).status, 401);
  assert.equal((await demander(env(), CLE, "POST")).status, 405);
});
