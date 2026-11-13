import { test } from "node:test";
import assert from "node:assert/strict";
import { messageClient, texteClient } from "../src/transfert.js";
import { OUTILS_ANNONCES, outilAnnonces } from "../src/annonces.js";

const ENV = { GESTION_ALIX_CLE: "k".repeat(40), GESTION_URL: "https://fourseasonsproperties.ch/", META_TOKEN: "jeton", META_NUMERO_ID: "N1", GRAPH: "v26.0" };
const FICHE = {
  titre: "Propriété d'exception", adresse: "Cologny, adresse sur demande", prix: "Prix sur demande",
  chiffres: [{ libelle: "Surface habitable", valeur: "650 m²" }, { libelle: "Chambres", valeur: "5" }],
};
const etat = { compte: "gl@fourseasonsgroup.ch", numero: "+41791252627", medias: [], tour: 1 };

function reseau(acces) {
  const requetes = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    requetes.push({ url: u, entetes: o.headers || {}, corps: o.body });
    if (u.startsWith("https://graph.facebook.com/")) return Response.json({});
    if (u.includes("/fiche?langue=")) return Response.json({ fiche: { ...FICHE, ...(u.endsWith("en") ? { titre: "Exceptional estate", adresse: "Cologny, address on request", prix: "Price on request", chiffres: [{ libelle: "Living area", valeur: "650 m²" }] } : {}) } });
    if (u.endsWith("/acces")) return Response.json(acces);
    return Response.json({ erreur: "Introuvable." }, { status: 404 });
  };
  return requetes;
}

test("le message à transférer : titre, adresse, chiffres, prix, lien, et le mot de passe d'un bien privé", async () => {
  const requetes = reseau({ prive: true, motDePasse: "Capite-2027" });
  const fiches = [];
  const r = await messageClient(ENV, { slug: "cologny-propriete-off-market", langue: "fr" }, etat, async (env, e) => fiches.push(e));
  const envoye = JSON.parse(requetes.find((q) => q.url.startsWith("https://graph.facebook.com/")).corps);
  assert.equal(envoye.to, "41791252627");
  assert.equal(envoye.text.body, "Propriété d'exception\nCologny, adresse sur demande\nSurface habitable : 650 m²\nChambres : 5\nPrix sur demande\nhttps://fourseasonsproperties.ch/property/cologny-propriete-off-market\nMot de passe : Capite-2027");
  assert.deepEqual(fiches, [{ slug: "cologny-propriete-off-market", langue: "fr", version: "marque" }]);
  // Le mot de passe ne revient pas à DeepSeek.
  assert.doesNotMatch(r, /Capite/);
  assert.match(r, /avec le mot de passe du bien/);
  // La gestion est appelée avec la clé et le compte.
  assert.equal(requetes[1].url, "https://fourseasonsproperties.ch/api/gestion/annonces/cologny-propriete-off-market/acces");
  assert.equal(requetes[1].entetes["x-gestion-compte"], "gl@fourseasonsgroup.ch");
});

test("en anglais : la fiche anglaise et le lien du miroir ; un bien public, sans mot de passe", async () => {
  const requetes = reseau({ prive: false, motDePasse: null });
  const r = await messageClient(ENV, { slug: "cologny-villa", langue: "en", fiche: false }, etat, async () => assert.fail("pas de fiche"));
  const envoye = JSON.parse(requetes.at(-1).corps).text.body;
  assert.equal(envoye, "Exceptional estate\nCologny, address on request\nLiving area: 650 m²\nPrice on request\nhttps://fourseasonsproperties.ch/en/property/cologny-villa");
  assert.match(r, /mot de passe du site, qu'il joint lui-même/);
});

test("un bien privé encore sans mot de passe : rien n'est envoyé", async () => {
  const requetes = reseau({ prive: true, motDePasse: null });
  await assert.rejects(messageClient(ENV, { slug: "x", langue: "fr" }, etat, async () => {}), /sans mot de passe enregistré/);
  assert.equal(requetes.filter((q) => q.url.startsWith("https://graph")).length, 0);
});

test("ni tiret long ni point médian dans le message, et l'outil est proposé à Alix", async () => {
  assert.equal(texteClient({ titre: "Villa — vue lac", adresse: "Cologny · Genève", chiffres: [], prix: "CHF 1’000’000.-" }, { lien: "https://x", langue: "fr" }),
    "Villa, vue lac\nCologny, Genève\nCHF 1’000’000.-\nhttps://x");
  assert.ok(OUTILS_ANNONCES.some((o) => o.name === "message_client"));
  reseau({ prive: false, motDePasse: null });
  assert.match(await outilAnnonces(ENV, "message_client", { slug: "cologny-villa", langue: "fr", fiche: false }, etat), /Message à transférer envoyé/);
});

test("un bien de Marbella : le lien mène à son site, public, sans parler du mot de passe du site", async () => {
  const requetes = reseau({ prive: false });
  const env = { ...ENV, SITE_MARBELLA: "https://fsp-marbella.pages.dev/" };
  const r = await messageClient(env, { slug: "marbella-villa-olie", langue: "en", fiche: false }, etat, async () => {});
  const envoye = JSON.parse(requetes.find((q) => q.url.startsWith("https://graph.facebook.com/")).corps);
  assert.match(envoye.text.body, /\nhttps:\/\/fsp-marbella\.pages\.dev\/en\/property\/marbella-villa-olie$/);
  assert.doesNotMatch(r, /mot de passe du site/);
  // La gestion reste celle du site principal.
  assert.ok(requetes.some((q) => q.url.startsWith("https://fourseasonsproperties.ch/api/gestion/annonces/marbella-villa-olie/")));
});

test("les trois sites : chaque bien sur le sien, le site suisse par défaut", async () => {
  const { siteDe, lienFiche, siteOuvert, nomDuSite } = await import("../src/gestion.js");
  const env = { GESTION_URL: "https://fourseasonsproperties.ch/", SITE_MARBELLA: "https://fsp-marbella.pages.dev", SITE_DUBAI: "https://fsp-dubai.pages.dev" };
  assert.deepEqual(["marbella-villa-olie", "dubai-the-acres", "cologny-villa", "chamonix-triplex"].map(siteDe), ["marbella", "dubai", "suisse", "suisse"]);
  assert.equal(lienFiche(env, "dubai-the-acres"), "https://fsp-dubai.pages.dev/property/dubai-the-acres");
  assert.equal(lienFiche(env, "cologny-villa", "en"), "https://fourseasonsproperties.ch/en/property/cologny-villa");
  assert.equal(siteOuvert(env, "marbella-villa-olie"), true);
  assert.equal(siteOuvert(env, "cologny-villa"), false);
  assert.equal(nomDuSite(env, "marbella-villa-olie"), "fsp-marbella.pages.dev");
  // Sans adresse propre réglée, un bien de Marbella reste sur le site principal.
  assert.equal(lienFiche({ GESTION_URL: env.GESTION_URL }, "marbella-villa-olie"), "https://fourseasonsproperties.ch/property/marbella-villa-olie");
});
