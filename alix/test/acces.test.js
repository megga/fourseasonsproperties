// Les mots de passe sur WhatsApp : verrouiller, déverrouiller, changer, celui
// du site, et l'envoi d'un mot de passe. Toujours confirmé au message
// suivant, et jamais rendu à DeepSeek.
import { test } from "node:test";
import assert from "node:assert/strict";
import { outilAnnonces } from "../src/annonces.js";
import { nouveauMotDePasse } from "../src/acces.js";

const ENV = { GESTION_URL: "https://fourseasonsproperties.ch", GESTION_ALIX_CLE: "k".repeat(40), META_TOKEN: "j", META_NUMERO_ID: "N1", GRAPH: "v26.0" };
const FORME = /^[A-Z][a-z]+-[A-Z][a-z]+-\d{4}$/;

function reseau({ prive = false, motDePasse = null } = {}) {
  const r = { puts: [], messages: [] };
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    const corps = o.body ? JSON.parse(o.body) : null;
    if (u.startsWith("https://graph.facebook.com/")) {
      r.messages.push(corps.text.body);
      return Response.json({});
    }
    const chemin = u.replace("https://fourseasonsproperties.ch/api/gestion", "");
    if (o.method === "PUT") {
      r.puts.push([chemin, corps]);
      return Response.json(chemin === "/acces/site" ? { ok: true } : { annonce: { titre: "Villa vue lac", localite: "Cologny" }, redeploiement: corps.prive !== prive });
    }
    if (chemin.endsWith("/acces")) return Response.json({ prive, motDePasse });
    return Response.json({ annonce: { slug: "cologny-villa", titre: "Villa vue lac", localite: "Cologny" } });
  };
  return r;
}
const etat = (moi = { role: "admin" }) => ({ compte: "gl@fourseasonsgroup.ch", numero: "+41791252627", moi, medias: [], aConfirmer: null, tour: 1 });

test("un mot de passe neuf : deux mots et quatre chiffres, différent à chaque fois", () => {
  const a = nouveauMotDePasse();
  assert.match(a, FORME);
  assert.notEqual(a, nouveauMotDePasse());
});

test("verrouiller : préparé, confirmé au message suivant, envoyé seul, jamais rendu à DeepSeek", async () => {
  const r = reseau();
  const e = etat();
  assert.match(await outilAnnonces(ENV, "acces_annonce", { slug: "cologny-villa", action: "verrouiller" }, e), /^À confirmer \(verrouiller\) : « Villa vue lac », Cologny ; elle ne s'ouvre plus qu'avec un mot de passe/);
  assert.equal(r.puts.length, 0);
  await assert.rejects(outilAnnonces(ENV, "confirmer_action", { slug: "cologny-villa" }, e), /pas encore confirmé/);
  e.tour = 2;
  const fait = await outilAnnonces(ENV, "confirmer_action", { slug: "cologny-villa" }, e);
  const [[chemin, corps]] = r.puts;
  assert.equal(chemin, "/annonces/cologny-villa/acces");
  assert.equal(corps.prive, true);
  assert.match(corps.motDePasse, FORME);
  assert.deepEqual(r.messages, ["Mot de passe de « Villa vue lac », Cologny :", corps.motDePasse]);
  assert.ok(!fait.includes(corps.motDePasse));
  assert.match(fait, /est verrouillée\. Le site sera à jour dans quelques minutes\. Le mot de passe est envoyé/);
  assert.equal(e.aConfirmer, null);
});

test("déjà verrouillée : rien à confirmer ; envoyer_mot_de_passe le donne, à copier", async () => {
  const r = reseau({ prive: true, motDePasse: "Capite-2027" });
  const e = etat();
  assert.match(await outilAnnonces(ENV, "acces_annonce", { slug: "cologny-villa", action: "verrouiller" }, e), /déjà verrouillée/);
  assert.equal(e.aConfirmer, null);
  const dit = await outilAnnonces(ENV, "envoyer_mot_de_passe", { slug: "cologny-villa" }, e);
  assert.deepEqual(r.messages, ["Mot de passe de « Villa vue lac », Cologny :", "Capite-2027"]);
  assert.ok(!dit.includes("Capite"));
});

test("changer avec un mot de passe dicté, tel quel ; déverrouiller sans mot de passe", async () => {
  let r = reseau({ prive: true, motDePasse: "Capite-2027" });
  let e = etat();
  await outilAnnonces(ENV, "acces_annonce", { slug: "cologny-villa", action: "changer", mot_de_passe: "Lac—Bleu 2028" }, e);
  e.tour = 2;
  await outilAnnonces(ENV, "confirmer_action", { slug: "cologny-villa" }, e);
  assert.deepEqual(r.puts[0][1], { prive: true, motDePasse: "Lac—Bleu 2028" });
  assert.equal(r.messages[0], "Nouveau mot de passe de « Villa vue lac », Cologny :");
  await assert.rejects(outilAnnonces(ENV, "acces_annonce", { slug: "cologny-villa", action: "changer", mot_de_passe: "abc" }, etat()), /6 à 64/);

  r = reseau({ prive: true, motDePasse: "Capite-2027" });
  e = etat();
  await outilAnnonces(ENV, "acces_annonce", { slug: "cologny-villa", action: "deverrouiller" }, e);
  e.tour = 2;
  assert.match(await outilAnnonces(ENV, "confirmer_action", { slug: "cologny-villa" }, e), /de nouveau visible de tous/);
  assert.deepEqual(r.puts[0][1], { prive: false });
  assert.equal(r.messages.length, 0);
});

test("le mot de passe du site : administrateur seulement, confirmé, envoyé seul", async () => {
  const r = reseau();
  await assert.rejects(outilAnnonces(ENV, "mot_de_passe_site", {}, etat({ role: "courtier" })), /administrateur/);
  const e = etat();
  assert.match(await outilAnnonces(ENV, "mot_de_passe_site", {}, e), /slug « site »/);
  e.tour = 2;
  const fait = await outilAnnonces(ENV, "confirmer_action", { slug: "site" }, e);
  const [[chemin, corps]] = r.puts;
  assert.equal(chemin, "/acces/site");
  assert.match(corps.motDePasse, FORME);
  assert.deepEqual(r.messages, ["Nouveau mot de passe du site :", corps.motDePasse]);
  assert.ok(!fait.includes(corps.motDePasse));
});
