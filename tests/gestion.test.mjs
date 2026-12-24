// Garde-fous de la gestion des annonces (templates/myproperties/gestion/serveur.mjs).
//
// La gestion écrit dans la donnée du site : une régression y publie de faux
// prix, ou laisse un courtier réécrire l'annonce d'un autre. Ces cas passent
// par le worker entier, avec une fausse API GitHub en mémoire.
//
// Usage : node tests/gestion.test.mjs, puis SOURCE=d1 node tests/gestion.test.mjs
// (les mêmes cas sur la donnée dans D1, et ceux propres à D1).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// La source de la donnée : « git » (le dépôt, par l'API GitHub) ou « d1 ».
const SOURCE = process.env.SOURCE === "d1" ? "d1" : "git";
const ICI = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.join(ICI, "..", "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash, formaterPrix, periodeDe } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { fauxGithub: fauxGithubCommun, donneesDeTest, fauxGemini, liaisonsD1 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const DONNEES = donneesDeTest(path.join(ICI, ".."));
const MDP = "mot-de-passe-de-test";
const HASH = await fabriquerHash(MDP);
const COMPTES = [
  { courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: HASH },
  { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: HASH },
];
const SECRET = "s".repeat(40);

// Une fausse API GitHub, partagée avec tests/gestion-annonces.test.mjs.
const RACINE = path.join(ICI, "..");
const fauxGithub = (options) => {
  const etat = fauxGithubCommun(RACINE, { source: SOURCE, ...options });
  Object.defineProperty(etat, "contenu", { get: () => etat.fichiers["config/myproperties-objets.json"] });
  return etat;
};

function env(extra = {}) {
  return {
    GESTION_COMPTES: JSON.stringify(COMPTES),
    GESTION_SECRET: SECRET,
    GESTION_GITHUB_TOKEN: "jeton",
    GEMINI_API_KEY: "g".repeat(30),
    ...liaisonsD1(),
    ...extra,
    ASSETS: { fetch: (r) => new Response(`CONTENU:${new URL(r.url).pathname}`) },
  };
}

const gemini = fauxGemini();
const req = (chemin, options = {}) => new Request("https://gestion.fourseasonsproperties.ch" + chemin, options);

async function connecter(email, mdp = MDP, e = env()) {
  const r = await worker.fetch(req("/gestion/connexion", { method: "POST", body: new URLSearchParams({ email, pass: mdp }) }), e);
  const cookie = (r.headers.get("Set-Cookie") || "").split(";")[0];
  return { r, cookie };
}

async function donnees(cookie, e = env()) {
  return (await worker.fetch(req("/api/gestion/donnees", { headers: { Cookie: cookie } }), e)).json();
}

function modifier(cookie, slug, sha, champs, entetes = {}) {
  return worker.fetch(req("/api/gestion/annonces/" + slug, {
    method: "PUT",
    headers: { Cookie: cookie, "Content-Type": "application/json", Origin: "https://gestion.fourseasonsproperties.ch", ...entetes },
    body: JSON.stringify({ sha, champs }),
  }), env());
}

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

// ── Configuration ──────────────────────────────────────────────
console.log("— configuration —");
cas("sans comptes ni secret, la gestion répond 503",
  (await worker.fetch(req("/gestion/"), { ASSETS: env().ASSETS })).status === 503);
cas("un secret trop court ferme aussi la porte",
  (await worker.fetch(req("/gestion/"), env({ GESTION_SECRET: "court" }))).status === 503);
cas("le code serveur ne se sert jamais",
  (await worker.fetch(req("/gestion/serveur.mjs"), env())).status === 404);

// ── Connexion ──────────────────────────────────────────────────
console.log("\n— connexion —");
fauxGithub();
const sansSession = await worker.fetch(req("/gestion/"), env());
cas("sans session, /gestion/ renvoie à la connexion",
  sansSession.status === 303 && sansSession.headers.get("Location") === "/gestion/connexion");
cas("sans session, l'API répond 401",
  (await worker.fetch(req("/api/gestion/donnees"), env())).status === 401);
cas("la page de connexion se sert sans session, hors de la porte du site",
  (await (await worker.fetch(req("/gestion/connexion"), env())).text()) === "CONTENU:/gestion/connexion.html");
cas("le dessin et la vidéo de la connexion se servent sans session",
  (await (await worker.fetch(req("/gestion/decor/geneve.mp4"), env())).text()) === "CONTENU:/gestion/decor/geneve.mp4");
const morceau = async (plage) => { const r = await worker.fetch(req("/gestion/decor/geneve.mp4", { headers: { Range: plage } }), env()); return [r.status, r.headers.get("Content-Range"), await r.text()].join("|"); };
cas("la vidéo de la connexion se lit par morceaux, comme Safari le demande",
  (await morceau("bytes=0-1")) === "206|bytes 0-1/33|CO" && (await morceau("bytes=8-")) === "206|bytes 8-32/33|/gestion/decor/geneve.mp4"
  && (await morceau("bytes=-3")) === "206|bytes 30-32/33|mp4" && (await morceau("bytes=99-")).startsWith("416|bytes */33|"));
const mauvais = await connecter("lea@fourseasonsproperties.ch", "faux");
cas("un mauvais mot de passe ne pose aucun cookie",
  mauvais.r.headers.get("Location") === "/gestion/connexion?erreur=1" && !mauvais.cookie);
const inconnu = await connecter("personne@exemple.ch");
cas("une adresse inconnue est refusée de la même façon",
  inconnu.r.headers.get("Location") === "/gestion/connexion?erreur=1" && !inconnu.cookie);
const lea = await connecter("LEA@fourseasonsproperties.ch");
cas("le bon mot de passe ouvre une session (adresse sans casse)",
  lea.r.status === 303 && lea.cookie.startsWith("mp_gestion="));
cas("le cookie est HttpOnly, Secure et SameSite=Strict",
  /HttpOnly/.test(lea.r.headers.get("Set-Cookie")) && /Secure/.test(lea.r.headers.get("Set-Cookie"))
  && /SameSite=Strict/.test(lea.r.headers.get("Set-Cookie")));
const avecLea = (chemin) => worker.fetch(req(chemin, { headers: { Cookie: lea.cookie } }), env());
cas("les scripts de app/ se gardent en revalidant, la page de la gestion jamais",
  (await avecLea("/gestion/app/socle.js")).headers.get("Cache-Control") === "private, no-cache"
  && (await avecLea("/gestion/")).headers.get("Cache-Control") === "private, no-store");
const falsifie = lea.cookie.replace(/.$/, (c) => (c === "A" ? "B" : "A"));
cas("un cookie falsifié est refusé",
  (await worker.fetch(req("/api/gestion/donnees", { headers: { Cookie: falsifie } }), env())).status === 401);
cas("une session ne survit pas au changement de secret",
  (await worker.fetch(req("/api/gestion/donnees", { headers: { Cookie: lea.cookie } }),
    env({ GESTION_SECRET: "t".repeat(40) }))).status === 401);
// La fenêtre de connexion du site : en arrière-plan, en JSON.
const enJson = (email, mdp = MDP) => worker.fetch(req("/gestion/connexion", {
  method: "POST", headers: { Accept: "application/json" }, body: new URLSearchParams({ email, pass: mdp }) }), env());
const refusJson = await enJson("lea@fourseasonsproperties.ch", "faux");
cas("en JSON, un mauvais mot de passe répond 401, sans cookie",
  refusJson.status === 401 && !refusJson.headers.get("Set-Cookie") && (await refusJson.json()).erreur);
// Les essais sont comptés avant d'être vérifiés (gestion/essais.mjs, relecture de sécurité du 23.12.2026).
{
  const depuis = (ip, email, mdp = MDP) => worker.fetch(req("/gestion/connexion", {
    method: "POST", headers: { Accept: "application/json", "CF-Connecting-IP": ip }, body: new URLSearchParams({ email, pass: mdp }) }), env());
  for (let i = 0; i < 5; i++) await depuis("198.51.100.30", "lea@fourseasonsproperties.ch", "faux-" + i);
  const ferme = await depuis("198.51.100.30", "lea@fourseasonsproperties.ch");
  cas("cinq échecs sur un compte depuis une adresse la ferment, même au bon mot de passe",
    ferme.status === 429 && !ferme.headers.get("Set-Cookie") && (await ferme.json()).erreur === "Trop d'essais. Réessayez plus tard.");
  cas("le même compte entre depuis une autre adresse : un tiers ne ferme pas la gestion à son titulaire",
    (await depuis("198.51.100.31", "lea@fourseasonsproperties.ch")).status === 200);
  const sansJs = await worker.fetch(req("/gestion/connexion", { method: "POST", headers: { "CF-Connecting-IP": "198.51.100.30" },
    body: new URLSearchParams({ email: "lea@fourseasonsproperties.ch", pass: MDP }) }), env());
  cas("sans JavaScript : renvoyé à la connexion, sans cookie", sansJs.status === 303 && !sansJs.headers.get("Set-Cookie"));
  for (let i = 0; i < 10; i++) await depuis("198.51.100.32", `inconnu-${i}@exemple.ch`, "faux");
  cas("dix échecs depuis une adresse la ferment à tous les comptes", (await depuis("198.51.100.32", "lea@fourseasonsproperties.ch")).status === 429);
  const rafale = await Promise.all(Array.from({ length: 20 }, (_, i) => depuis("198.51.100.33", "lea@fourseasonsproperties.ch", "rafale-" + i)));
  cas("vingt essais envoyés ensemble : cinq vérifiés au plus", rafale.filter((r) => r.status === 401).length <= 5 && rafale.every((r) => r.status === 401 || r.status === 429));
  for (let i = 0; i < 8; i++) await depuis("198.51.100.34", "lea@fourseasonsproperties.ch");
  cas("une entrée réussie ne compte pas", (await depuis("198.51.100.34", "lea@fourseasonsproperties.ch")).status === 200);
}
const accordJson = await enJson("lea@fourseasonsproperties.ch");
const corpsJson = await accordJson.json();
cas("en JSON, le bon mot de passe répond 200, pose le cookie et indique la gestion",
  accordJson.status === 200 && corpsJson.ok === true && corpsJson.suite === "/gestion/"
  && /^mp_gestion=.+HttpOnly; Secure; SameSite=Strict$/.test(accordJson.headers.get("Set-Cookie")));
const session = async (cookie) => (await worker.fetch(req("/gestion/session", cookie ? { headers: { Cookie: cookie } } : {}), env())).json();
cas("/gestion/session dit si la session est ouverte, sans renvoyer ailleurs",
  (await session()).connecte === false && (await session(lea.cookie)).connecte === true
  && (await session(falsifie)).connecte === false);
cas("/gestion/session ne compte pas la clé d'Alix comme une session du navigateur",
  (await (await worker.fetch(req("/gestion/session", { headers: { Authorization: "Bearer " + "k".repeat(40), "X-Gestion-Compte": "gl@fourseasonsgroup.ch" } }),
    env({ GESTION_ALIX_CLE: "k".repeat(40), GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch" }))).json()).connecte === false);
cas("les photos du site se servent sous /gestion/images/",
  (await (await worker.fetch(req("/gestion/images/a.jpg", { headers: { Cookie: lea.cookie } }), env())).text())
  === "CONTENU:/images/a.jpg");

// ── Données ────────────────────────────────────────────────────
console.log("\n— données —");
let d = await donnees(lea.cookie);
cas("toutes les annonces sont lues", d.annonces.length === JSON.parse(DONNEES).annonces.length);
cas("la session dit qui est connecté", d.moi.courtier === "lea-frossard" && d.moi.role === "courtier");
cas("la clé d'un mandat confidentiel ne sort jamais", !JSON.stringify(d).includes("cle_acces"));

// ── Droits ─────────────────────────────────────────────────────
console.log("\n— droits —");
const deLea = d.annonces.find((a) => a.courtier === "lea-frossard");
const deGregory = d.annonces.find((a) => a.courtier === "gregory-lyonnet");
cas("un courtier ne modifie pas l'annonce d'un autre",
  (await modifier(lea.cookie, deGregory.slug, d.sha, { titre: "Piratage" })).status === 403);
cas("une autre origine est refusée",
  (await modifier(lea.cookie, deLea.slug, d.sha, { titre: "X" }, { Origin: "https://ailleurs.example" })).status === 403);

// ── Enregistrement ─────────────────────────────────────────────
console.log("\n— enregistrement —");
let gh = fauxGithub();
d = await donnees(lea.cookie);
let r = await modifier(lea.cookie, deLea.slug, d.sha, {
  titre: "  Nouveau   titre ",
  prix: { montant: 1950000, devise: "EUR" },
});
let ecrit = JSON.parse(gh.contenu).annonces.find((a) => a.slug === deLea.slug);
cas("un courtier modifie sa propre annonce", r.status === 200);
cas("le titre est nettoyé des espaces en trop", ecrit.titre === "Nouveau titre" && ecrit.en.titre === "EN: Nouveau titre");
cas("le prix s'écrit dans les deux langues",
  ecrit.prix === (deLea.transaction === "location" ? "EUR 1’950’000.-/mois" : "EUR 1’950’000.-")
  && ecrit.en.prix === (deLea.transaction === "location" ? "EUR 1,950,000 / month" : "EUR 1,950,000"));
cas("le commit porte le nom du courtier", gh.commits[0].author.name === "Léa Frossard");
const avant = JSON.parse(DONNEES), apres = JSON.parse(gh.contenu);
avant.annonces.find((a) => a.slug === deLea.slug).titre = null;
apres.annonces.find((a) => a.slug === deLea.slug).titre = null;
for (const o of [avant, apres]) {
  const a = o.annonces.find((x) => x.slug === deLea.slug);
  a.prix = a.en.prix = a.en.titre = null;
}
cas("rien d'autre ne change dans le fichier", JSON.stringify(avant) === JSON.stringify(apres));
cas("le fichier garde sa mise en forme", gh.contenu.startsWith('{\n  "courtiers": [') && gh.contenu.endsWith("}\n"));

r = await modifier(lea.cookie, deLea.slug, d.sha, { titre: "Encore" });
cas("un enregistrement sur une version dépassée répond 409", r.status === 409);

gh = fauxGithub();
d = await donnees(lea.cookie);
r = await modifier(lea.cookie, deLea.slug, d.sha, { prix: { surDemande: true } });
ecrit = JSON.parse(gh.contenu).annonces.find((a) => a.slug === deLea.slug);
cas("« sur demande » retire le prix anglais", r.status === 200 && ecrit.prix === "Prix sur demande" && !("prix" in ecrit.en));

// ── Validation ─────────────────────────────────────────────────
console.log("\n— validation —");
gh = fauxGithub();
d = await donnees(lea.cookie);
const desc = deLea.description;
const descEn = deLea.en.description;
gemini.appels.length = 0;
cas("une description ajoutée en français est traduite avec les mêmes blocs",
  (await modifier(lea.cookie, deLea.slug, d.sha, { description: desc.concat(["Un paragraphe de plus."]) })).status === 200
  && gemini.appels.length === 1
  && JSON.parse(gh.contenu).annonces.find((a) => a.slug === deLea.slug).en.description.at(-1) === "EN: Un paragraphe de plus.");
gh = fauxGithub();
d = await donnees(lea.cookie);
gemini.appels.length = 0;
cas("l'anglais donné par Alix reste tel quel, sans traduction",
  (await modifier(lea.cookie, deLea.slug, d.sha, {
    description: desc.concat(["Un paragraphe de plus."]),
    en: { description: descEn.concat(["One more paragraph."]) },
  })).status === 200 && gemini.appels.length === 0
  && JSON.parse(gh.contenu).annonces.find((a) => a.slug === deLea.slug).en.description.at(-1) === "One more paragraph.");
gh = fauxGithub();
d = await donnees(lea.cookie);
gemini.panne = true;
r = await modifier(lea.cookie, deLea.slug, d.sha, { titre: "Titre sans traduction" });
let lu = await r.json();
ecrit = JSON.parse(gh.contenu).annonces.find((a) => a.slug === deLea.slug);
cas("une traduction en panne : le français passe, l'anglais d'avant est gardé et à revoir, la gestion le dit",
  r.status === 200 && ecrit.titre === "Titre sans traduction" && ecrit.en.titre === deLea.en.titre
  && ecrit.en.revoir?.titre === true && lu.annonce.en.revoir.titre === true && /Le texte anglais est gardé/.test(lu.avertissement));
gh = fauxGithub();
d = await donnees(lea.cookie);
r = await modifier(lea.cookie, deLea.slug, d.sha, { description: desc.concat(["Sans anglais possible."]) });
cas("une traduction en panne sans anglais à garder (bloc nouveau) : rien n'est enregistré", r.status === 502 && gh.commits.length === 0 && /traduction/i.test((await r.json()).erreur));
gemini.panne = false;
gemini.deforme = true;
r = await modifier(lea.cookie, deLea.slug, d.sha, { description: desc.concat(["Un bloc à traduire."]) });
cas("une traduction qui change les blocs est refusée", r.status === 502 && gh.commits.length === 0);
gemini.deforme = false;
gemini.appels.length = 0;
cas("un courtier ne déclenche pas de traduction sur l'annonce d'un autre",
  (await modifier(lea.cookie, deGregory.slug, d.sha, { titre: "Piratage" })).status === 403 && gemini.appels.length === 0);
r = await modifier(lea.cookie, deLea.slug, d.sha, { prix: { surDemande: true } });
cas("un prix seul ne traduit rien", r.status === 200 && gemini.appels.length === 0);
d = await donnees(lea.cookie);
cas("intertitres et listes restent des blocs structurés",
  JSON.stringify(d.annonces.find((a) => a.slug === deLea.slug).description.slice(0, desc.length)) === JSON.stringify(desc));
cas("un titre vide est refusé", (await modifier(lea.cookie, deLea.slug, d.sha, { titre: "  " })).status === 400);
cas("un prix négatif est refusé",
  (await modifier(lea.cookie, deLea.slug, d.sha, { prix: { montant: -5, devise: "CHF" } })).status === 400);
cas("une devise inconnue est refusée",
  (await modifier(lea.cookie, deLea.slug, d.sha, { prix: { montant: 5, devise: "USD" } })).status === 400);
cas("un refus n'écrit rien", gh.commits.length === 1);

// ── La fiche bilingue (Greg, 10.12.2026) ───────────────────────
console.log("\n— fiche bilingue —");
{
  const anglais = (cookie, slug, geste, corps) => worker.fetch(req(`/api/gestion/annonces/${slug}/${geste}`, {
    method: "POST",
    headers: { Cookie: cookie, "Content-Type": "application/json", Origin: "https://gestion.fourseasonsproperties.ch" },
    body: JSON.stringify(corps),
  }), env());
  const lire = () => JSON.parse(gh.contenu).annonces.find((a) => a.slug === deLea.slug);
  gh = fauxGithub();
  d = await donnees(lea.cookie);
  const base = d.annonces.find((a) => a.slug === deLea.slug);
  const fr0 = base.description, en0 = base.en.description;
  const [p0, p1] = fr0.map((b, i) => (typeof b === "string" ? i : -1)).filter((i) => i >= 0);
  cas("l'annonce d'essai a deux paragraphes, sans origine ni passage à revoir", p1 > p0 && !base.en.origine && !base.en.revoir);

  // L'anglais écrit seul : ce qui change devient « main », sans traduction.
  gemini.appels.length = 0;
  const enMain = en0.map((b, i) => (i === p0 ? "Written by hand." : b));
  r = await modifier(lea.cookie, deLea.slug, d.sha, { en: { titre: "Hand title", accroche: base.en.accroche, description: enMain } });
  let a = lire();
  cas("l'anglais modifié devient « main », le reste reste « auto », sans traduction",
    r.status === 200 && gemini.appels.length === 0 && a.en.titre === "Hand title" && a.en.description[p0] === "Written by hand."
    && a.en.origine.titre === "main" && a.en.origine.accroche === "auto" && a.en.origine.description[p0] === "main"
    && a.en.origine.description.filter((x) => x === "main").length === 1 && !a.en.revoir && a.titre === base.titre);
  cas("la réponse porte l'origine", (await r.json()).annonce.en.origine.titre === "main");
  d = await donnees(lea.cookie);

  // Le français change : l'« auto » se retraduit, le « main » est gardé et à revoir.
  gemini.appels.length = 0;
  const fr1 = fr0.map((b, i) => (i === p0 ? "Premier paragraphe revu." : i === p1 ? "Second paragraphe revu." : b));
  r = await modifier(lea.cookie, deLea.slug, d.sha, { titre: "Titre revu", description: fr1 });
  a = lire();
  cas("le français modifié retraduit l'« auto » seulement",
    r.status === 200 && gemini.appels.length === 1 && !("titre" in gemini.appels[0])
    && JSON.stringify(gemini.appels[0].description) === JSON.stringify(["Second paragraphe revu."])
    && a.en.description[p1] === "EN: Second paragraphe revu.");
  cas("le « main » est gardé et entre dans « revoir »",
    a.titre === "Titre revu" && a.en.titre === "Hand title" && a.en.description[p0] === "Written by hand."
    && a.en.revoir.titre === true && JSON.stringify(a.en.revoir.description) === JSON.stringify([p0]));

  // Un bloc ajouté en tête, le dernier retiré : les blocs se retrouvent par leur texte.
  gemini.appels.length = 0;
  d = await donnees(lea.cookie);
  const fr2 = ["Bloc tout neuf."].concat(fr1.slice(0, -1));
  r = await modifier(lea.cookie, deLea.slug, d.sha, { description: fr2 });
  a = lire();
  cas("bloc ajouté : seul le nouveau se traduit",
    r.status === 200 && gemini.appels.length === 1 && JSON.stringify(gemini.appels[0].description) === JSON.stringify(["Bloc tout neuf."])
    && a.en.description[0] === "EN: Bloc tout neuf." && a.en.description.length === fr2.length);
  cas("bloc retiré et blocs décalés : le « main » garde son anglais, son origine et « revoir »",
    a.en.description[p0 + 1] === "Written by hand." && a.en.origine.description[p0 + 1] === "main"
    && a.en.origine.description[0] === "auto" && a.en.origine.description.length === fr2.length
    && JSON.stringify(a.en.revoir.description) === JSON.stringify([p0 + 1]) && a.en.description[p1 + 1] === "EN: Second paragraphe revu.");

  // Garder et retraduire.
  r = await anglais(lea.cookie, deLea.slug, "garder", { passages: ["titre"] });
  a = lire();
  cas("garder sort le passage de « revoir » sans rien changer",
    r.status === 200 && a.en.titre === "Hand title" && !a.en.revoir.titre && a.en.origine.titre === "main" && (await r.json()).annonce.en.revoir.description[0] === p0 + 1);
  const commits = gh.commits.length;
  r = await anglais(lea.cookie, deLea.slug, "garder", { passages: ["titre"] });
  cas("garder ce qui n'est pas à revoir n'écrit rien", r.status === 200 && gh.commits.length === commits);
  gemini.appels.length = 0;
  r = await anglais(lea.cookie, deLea.slug, "traduire", { passages: [p0 + 1] });
  a = lire();
  cas("retraduire repasse le bloc en « auto » et le sort de « revoir »",
    r.status === 200 && gemini.appels.length === 1 && a.en.description[p0 + 1] === "EN: Premier paragraphe revu."
    && a.en.origine.description[p0 + 1] === "auto" && !a.en.revoir && a.en.titre === "Hand title");
  r = await anglais(lea.cookie, deLea.slug, "traduire", { passages: "tout" });
  a = lire();
  cas("retraduire tout : tout redevient « auto », l'origine disparaît", r.status === 200 && a.en.titre === "EN: Titre revu" && !a.en.origine && !a.en.revoir);
  cas("des passages inconnus sont refusés", (await anglais(lea.cookie, deLea.slug, "traduire", { passages: ["prix", 999] })).status === 400);
  cas("retraduire l'annonce d'un autre est refusé", (await anglais(lea.cookie, deGregory.slug, "traduire", { passages: "tout" })).status === 403);
  gemini.panne = true;
  r = await anglais(lea.cookie, deLea.slug, "traduire", { passages: ["titre"] });
  cas("retraduire en panne : 502, rien d'écrit", r.status === 502 && lire().en.titre === "EN: Titre revu");
  gemini.panne = false;

  // Alix passe l'anglais avec le français : il est « main », jamais retraduit.
  gemini.appels.length = 0;
  d = await donnees(lea.cookie);
  r = await modifier(lea.cookie, deLea.slug, d.sha, { accroche: "Accroche d'Alix.", en: { accroche: "Alix's hook." } });
  a = lire();
  cas("l'anglais d'Alix est « main », sans traduction", r.status === 200 && gemini.appels.length === 0 && a.en.accroche === "Alix's hook." && a.en.origine.accroche === "main");

  // Un paragraphe inséré juste avant un bloc « main » retouché : le retouché garde son anglais, l'inséré se traduit.
  gh = fauxGithub();
  d = await donnees(lea.cookie);
  r = await modifier(lea.cookie, deLea.slug, d.sha, { en: { description: en0.map((b, i) => (i === p0 ? "Written by hand." : b)) } });
  d = await donnees(lea.cookie);
  gemini.appels.length = 0;
  const insere = "Une piscine chauffée prolonge la terrasse plein sud.";
  const retouche = fr0[p0] + " Retouché.";
  const fr3 = [...fr0.slice(0, p0), insere, retouche, ...fr0.slice(p0 + 1)];
  r = await modifier(lea.cookie, deLea.slug, d.sha, { description: fr3 });
  a = lire();
  cas("bloc inséré avant un « main » retouché : l'inséré se traduit, le retouché garde son anglais et passe à revoir",
    r.status === 200 && gemini.appels.length === 1 && JSON.stringify(gemini.appels[0].description) === JSON.stringify([insere])
    && a.en.description[p0] === "EN: " + insere && a.en.origine.description[p0] === "auto"
    && a.en.description[p0 + 1] === "Written by hand." && a.en.origine.description[p0 + 1] === "main"
    && JSON.stringify(a.en.revoir?.description) === JSON.stringify([p0 + 1]));

  // L'anglais libre (Greg, 13.12.2026) : un autre découpage que le français est accepté, compte comme un seul passage
  // « main », passe à revoir quand le français change, et se retraduit en entier.
  gh = fauxGithub();
  d = await donnees(lea.cookie);
  gemini.appels.length = 0;
  const enLibre = [en0[p0] + " " + en0[p1], ["liste", ["Pool", "Lake view", "Garage"]], "One more paragraph by hand."];
  r = await modifier(lea.cookie, deLea.slug, d.sha, { en: { description: enLibre } });
  a = lire();
  cas("un anglais d'un autre découpage est accepté tel quel, tout « main », sans traduction",
    r.status === 200 && gemini.appels.length === 0 && JSON.stringify(a.en.description) === JSON.stringify(enLibre)
    && a.en.origine.description.length === fr0.length && a.en.origine.description.every((x) => x === "main") && !a.en.revoir);
  d = await donnees(lea.cookie);
  r = await modifier(lea.cookie, deLea.slug, d.sha, { description: fr0.map((b, i) => (i === p0 ? "Premier paragraphe changé." : b)) });
  a = lire();
  cas("le français change : l'anglais libre est gardé, sans traduction, et passe à revoir en un seul passage",
    r.status === 200 && gemini.appels.length === 0 && JSON.stringify(a.en.description) === JSON.stringify(enLibre)
    && JSON.stringify(a.en.revoir?.description) === "[0]");
  r = await anglais(lea.cookie, deLea.slug, "traduire", { passages: [0] });
  a = lire();
  cas("retraduire l'anglais libre le refait en entier, au découpage du français",
    r.status === 200 && a.en.description.length === a.description.length && a.en.description[p0] === "EN: Premier paragraphe changé." && !a.en.revoir);

  // L'accroche anglaise que l'écran envoie : la première phrase de la description anglaise, pas une saisie à la main.
  gh = fauxGithub();
  d = await donnees(lea.cookie);
  const enBase = d.annonces.find((x) => x.slug === deLea.slug).en;
  const premierePhrase = (blocs) => {
    const t = String((blocs.find((b) => typeof b === "string" && b.trim()) ?? "")).replace(/\s+/g, " ").trim();
    return (/^.{20,}?[.!?…](?=\s+[«"A-ZÀ-ÖØ-Þ]|$)/.exec(t) || [t])[0];
  };
  const accrocheEcran = premierePhrase(enBase.description);
  r = await modifier(lea.cookie, deLea.slug, d.sha, { en: { titre: "Only the title", accroche: accrocheEcran, description: enBase.description } });
  a = lire();
  cas("l'accroche qui suit la description anglaise n'est pas « main »",
    r.status === 200 && accrocheEcran !== enBase.accroche && a.en.titre === "Only the title" && a.en.origine?.titre === "main"
    && a.en.origine.accroche === "auto" && !a.en.revoir);
  d = await donnees(lea.cookie);
  r = await modifier(lea.cookie, deLea.slug, d.sha, { accroche: "Une accroche française revue." });
  a = lire();
  cas("puis le français de l'accroche change : elle se retraduit, rien à revoir",
    r.status === 200 && a.en.accroche === "EN: Une accroche française revue." && !a.en.revoir);

  // Retraduire borne le titre anglais comme l'enregistrement (140 caractères).
  gh = fauxGithub();
  d = await donnees(lea.cookie);
  const long = "Villa ".repeat(23).trim();
  r = await modifier(lea.cookie, deLea.slug, d.sha, { titre: long, en: { titre: "Hand" } });
  r = await anglais(lea.cookie, deLea.slug, "traduire", { passages: ["titre"] });
  a = lire();
  cas("retraduire borne le titre anglais à 140 caractères",
    long.length <= 140 && ("EN: " + long).length > 140 && r.status === 200 && a.en.titre.length <= 140 && a.en.titre.startsWith("EN: Villa"));

  // Une description de plus de 200 blocs est refusée, sans traduction.
  gemini.appels.length = 0;
  d = await donnees(lea.cookie);
  r = await modifier(lea.cookie, deLea.slug, d.sha, { description: Array.from({ length: 201 }, (_, i) => `Bloc ${i}.`) });
  cas("une description de plus de 200 blocs est refusée (400), sans traduction",
    r.status === 400 && /200 blocs/.test((await r.json()).erreur) && gemini.appels.length === 0);
}

// ── Le compte admin ────────────────────────────────────────────
console.log("\n— admin —");
const greg = await connecter("gl@fourseasonsgroup.ch");
d = await donnees(greg.cookie);
cas("un compte admin modifie l'annonce d'un autre courtier",
  (await modifier(greg.cookie, deLea.slug, d.sha, { titre: "Par Grégory" })).status === 200);

// ── Le format des prix ─────────────────────────────────────────
console.log("\n— prix —");
const o = JSON.parse(DONNEES);
cas("le format reproduit tous les prix du site, en français et en anglais",
  o.annonces.every((a) => {
    const p = /\d/.test(a.prix)
      ? formaterPrix({ montant: +a.prix.replace(/\D/g, ""), devise: a.prix.slice(0, 3) }, a.transaction, periodeDe(a.prix))
      : formaterPrix({ surDemande: true }, a.transaction);
    return p.fr === a.prix && (p.en || undefined) === a.en.prix;
  }));
cas("un loyer annuel en dirhams garde sa devise et sa période",
  formaterPrix({ montant: 160000, devise: "AED" }, "location", periodeDe("AED 155’000.-/an")).fr === "AED 160’000.-/an"
  && formaterPrix({ montant: 160000, devise: "AED" }, "location", periodeDe("AED 155’000.-/an")).en === "AED 160,000 / year");
cas("un loyer à la semaine le reste quand son montant change",
  formaterPrix({ montant: 6000, devise: "EUR" }, "location", periodeDe("EUR 5’000.-/semaine")).fr === "EUR 6’000.-/semaine"
  && formaterPrix({ montant: 6000, devise: "EUR" }, "location", periodeDe("EUR 5’000.-/semaine")).en === "EUR 6,000 / week");

// ── Le dépôt ───────────────────────────────────────────────────
console.log("\n— dépôt —");
cas("la donnée se lit par son blob, au-delà du mégaoctet de l'API contents",
  DONNEES.length > 1024 * 1024 && (fauxGithub(), (await donnees(lea.cookie)).annonces.length === JSON.parse(DONNEES).annonces.length));
if (SOURCE === "git") {
  // Propres à Git : la branche que le déploiement fait bouger. En D1, les mêmes `bouger` servent à l'export, plus bas.
  gh = fauxGithub({ bouger: 2 });
  d = await donnees(lea.cookie);
  r = await modifier(lea.cookie, deLea.slug, d.sha, { titre: "Malgré le déploiement" });
  cas("la branche qui bouge (pages recommitées) n'empêche pas l'enregistrement",
    r.status === 200 && gh.refus === 2 && JSON.parse(gh.contenu).annonces.find((a) => a.slug === deLea.slug).titre === "Malgré le déploiement");
  cas("le commit part du dernier commit de la branche", gh.commits[0].parents[0] === "deploiement-2");
  gh = fauxGithub({ bouger: 5 });
  d = await donnees(lea.cookie);
  cas("une branche qui ne cesse de bouger finit en 409, sans rien écrire",
    (await modifier(lea.cookie, deLea.slug, d.sha, { titre: "X" })).status === 409 && gh.commits.length === 0);
}

// ── D1 ─────────────────────────────────────────────────────────
if (SOURCE === "d1") {
  console.log("\n— D1 —");
  const { lire, modifierDepot, exporterVersGit, versJson, CHEMIN_DONNEES, CHEMINS_D1, SITES, ETAT_ECHEC, ETAT_VERSION } = await import(pathToFileURL(path.join(SITE, "gestion", "depot.mjs")));
  const { lireD1 } = await import(pathToFileURL(path.join(SITE, "gestion", "annonces-d1.mjs")));
  const { fauxD1, BIEN_ESSAI } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
  // Ce qui part après la réponse (l'export vers Git) : gardé, pour que le test l'attende.
  const fond = () => ({ promesses: [], waitUntil(p) { this.promesses.push(p); } });
  const ORIGINE = "https://gestion.fourseasonsproperties.ch";
  const poster = (chemin, cookie, e = env(), ctx = fond()) => worker.fetch(req(chemin, { method: "POST", headers: { Cookie: cookie, Origin: ORIGINE } }), e, ctx);
  const enregistrer = (cookie, sha, champs, e = env(), ctx = fond()) => worker.fetch(req("/api/gestion/annonces/" + deLea.slug, {
    method: "PUT", headers: { Cookie: cookie, "Content-Type": "application/json", Origin: ORIGINE }, body: JSON.stringify({ sha, champs }),
  }), e, ctx);
  // L'appel à GitHub de la gestion, réduit à ce que la fausse API lit.
  const githubDeTest = async (_config, methode, chemin, corps) => {
    const rep = await fetch(`https://api.github.com/repos/megga/fourseasonsproperties/${chemin}`, { method: methode, body: corps ? JSON.stringify(corps) : undefined });
    return { ok: rep.ok, status: rep.status, corps: await rep.json() };
  };
  const etatDe = async (cle) => (await gh.db.prepare("SELECT valeur FROM etat WHERE cle = ?").bind(cle).first())?.valeur ?? null;
  // La base entière, version comprise : pour dire qu'un refus n'a rien écrit.
  const instantane = async () => { const l = await lireD1(gh.db, CHEMINS_D1); return JSON.stringify([l.tete, l.textes]); };
  const annonceD1 = (slug = deLea.slug) => gh.donnees().annonces.find((a) => a.slug === slug);

  // L'import, comme à la bascule : la gestion lit encore Git, la base est liée.
  const enGit = () => env({ ANNONCES_SOURCE: "git" });
  gh = fauxGithub();
  r = await poster("/api/gestion/annonces/importer", greg.cookie, enGit());
  let corps = await r.json();
  cas("importer rend l'identité", r.status === 200 && corps.identique === true && corps.annonces === JSON.parse(DONNEES).annonces.length);
  cas("un non-administrateur ne peut pas importer", (await poster("/api/gestion/annonces/importer", lea.cookie, enGit())).status === 403);
  cas("un non-administrateur ne peut pas exporter", (await poster("/api/gestion/export", lea.cookie)).status === 403);
  {
    const vide = await fauxD1();
    // Comme à la bascule : la gestion lit encore Git, la base est liée et vide.
    r = await poster("/api/gestion/annonces/importer", greg.cookie, env({ ANNONCES: vide, ANNONCES_SOURCE: "git" }));
    corps = await r.json();
    const relu = await lireD1(vide, CHEMINS_D1);
    cas("en source git, l'import prépare une base vide, et elle rend chaque fichier de Git à l'octet près",
      r.status === 200 && corps.identique === true && CHEMINS_D1.every((c) => relu.textes[c] === gh.git.fichiers[c]));
  }
  {
    // Un fichier que D1 ne rendrait pas tel quel (le JSON sur une ligne) : l'import le dit.
    gh = fauxGithub();
    gh.git.poser(CHEMIN_DONNEES, JSON.stringify(JSON.parse(DONNEES)) + "\n");
    r = await poster("/api/gestion/annonces/importer", greg.cookie, enGit());
    corps = await r.json();
    cas("un fichier qui ne revient pas à l'identique : 500, avec son chemin", r.status === 500 && corps.chemin === CHEMIN_DONNEES && corps.identique === false);
  }

  // Les refus : Alix, et chaque route hors de sa source
  {
    gh = fauxGithub();
    const CLE = "k".repeat(40);
    const eAlix = env({ GESTION_ALIX_CLE: CLE, GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch" });
    const parAlix = (chemin) => worker.fetch(req(chemin, { method: "POST", headers: { Authorization: `Bearer ${CLE}`, "X-Gestion-Compte": "gl@fourseasonsgroup.ch" } }), eAlix, fond());
    const commitsGit = gh.git.commits.length;
    const textesAvant = (await lireD1(gh.db, CHEMINS_D1)).textes;
    r = await parAlix("/api/gestion/annonces/importer");
    const r2 = await parAlix("/api/gestion/export");
    cas("Alix, même au nom d'un administrateur, ne peut ni importer ni exporter",
      r.status === 403 && r2.status === 403 && (await r.json()).erreur === "Réservé à l'administrateur de l'agence." && gh.git.commits.length === commitsGit);

    await gh.ecrireAilleurs((donnees) => { donnees.annonces[0].accroche = "Pas encore dans Git"; });
    const avantImport = await lireD1(gh.db, CHEMINS_D1);
    r = await poster("/api/gestion/annonces/importer", greg.cookie);
    const apresImport = await lireD1(gh.db, CHEMINS_D1);
    cas("en source d1, l'import est refusé (409) et la base reste à l'octet près",
      r.status === 409 && avantImport.tete === apresImport.tete && CHEMINS_D1.every((c) => apresImport.textes[c] === avantImport.textes[c])
      && CHEMINS_D1.some((c) => avantImport.textes[c] !== textesAvant[c]));

    const gitAvant = { ...gh.git.fichiers };
    const appelsAvant = gh.git.appels;
    r = await poster("/api/gestion/export", greg.cookie, env({ ANNONCES_SOURCE: "git", ANNONCES: gh.db }));
    const exportGit = await exporterVersGit({ source: "git", db: gh.db, branche: "main" }, githubDeTest);
    cas("en source git, l'export est refusé (409), sans appel à GitHub ni commit, Git à l'octet près",
      r.status === 409 && exportGit.ok === false && gh.git.appels === appelsAvant && gh.git.commits.length === commitsGit
      && Object.keys(gitAvant).length === Object.keys(gh.git.fichiers).length && Object.keys(gitAvant).every((c) => gh.git.fichiers[c] === gitAvant[c]));
  }

  // ANNONCES_SOURCE : absente, vide, « git » ou « d1 », rien d'autre
  {
    gh = fauxGithub();
    const statut = async (valeur) => (await worker.fetch(req("/api/gestion/donnees", { headers: { Cookie: lea.cookie } }), env({ ANNONCES_SOURCE: valeur }))).status;
    cas("ANNONCES_SOURCE « D1 » ou « d1 » suivi d'une espace : 503 ; vide : la gestion répond",
      (await statut("D1")) === 503 && (await statut("d1 ")) === 503 && (await statut("dl")) === 503 && (await statut("")) === 200);
  }

  // Le réimport d'une base en service : seulement avec sa version courante
  {
    gh = fauxGithub();
    d = await donnees(lea.cookie);
    await enregistrer(lea.cookie, d.sha, { titre: "Déjà en service" });
    const version = (await lireD1(gh.db, [CHEMIN_DONNEES])).tete.slice(1);
    const avant = await instantane();
    r = await poster("/api/gestion/annonces/importer", greg.cookie, enGit());
    const sansConfirmation = r.status === 409 && (await r.json()).version === version && (await instantane()) === avant;
    r = await poster("/api/gestion/annonces/importer?ecraser=" + (Number(version) - 1), greg.cookie, enGit());
    const fausse = r.status === 409 && (await instantane()) === avant;
    cas("une base qui a un journal : sans confirmation, ou avec une autre version, 409 et la base à l'octet près, version comprise",
      sansConfirmation && fausse && annonceD1().titre === "Déjà en service");
    r = await poster("/api/gestion/annonces/importer?ecraser=" + version, greg.cookie, enGit());
    cas("avec la version courante en confirmation, l'import passe et rend Git",
      r.status === 200 && (await r.json()).identique === true && annonceD1().titre === deLea.titre);
  }

  // Un fichier changé dans Git depuis l'import : l'export ne l'écrase pas
  {
    gh = fauxGithub();
    r = await poster("/api/gestion/annonces/importer", greg.cookie, enGit());
    const importe = r.status === 200;
    const chassis = "config/myproperties-chassis.json";
    gh.git.poser(chassis, gh.git.fichiers[chassis] + "\n");
    const gitAvant = { ...gh.git.fichiers };
    d = await donnees(lea.cookie);
    const ctx = fond();
    const notes = [];
    const erreurOrigine = console.error;
    console.error = (...m) => notes.push(m.join(" "));
    try {
      r = await enregistrer(lea.cookie, d.sha, { titre: "Écrit malgré Git" }, env({ ANNONCES_EXPORT_GIT: "1" }), ctx);
      const [export_] = await Promise.all(ctx.promesses);
      const echec = JSON.parse((await etatDe(ETAT_ECHEC)) ?? "{}");
      cas("un fichier changé dans Git depuis l'import : aucun commit, Git intact, l'échec noté avec son chemin, l'annonce écrite dans D1",
        importe && r.status === 200 && export_.ok === false && gh.git.commits.length === 0
        && Object.keys(gitAvant).every((c) => gh.git.fichiers[c] === gitAvant[c])
        && echec.raison === "fichier-change" && echec.chemin === chassis && notes.some((n) => n.includes(chassis))
        && annonceD1().titre === "Écrit malgré Git");
    } finally {
      console.error = erreurOrigine;
    }
  }

  // Le sha et l'attendu
  gh = fauxGithub();
  d = await donnees(lea.cookie);
  cas("le sha de la donnée est « d » suivi de la version de la base", /^d\d+$/.test(d.sha));
  r = await enregistrer(lea.cookie, d.sha, { titre: "Premier passage" });
  const apres = (await r.json()).sha;
  const commitsAvant = gh.commits.length;
  const texteAvant = gh.fichiers[CHEMIN_DONNEES];
  r = await enregistrer(lea.cookie, d.sha, { titre: "Sur une version périmée" });
  cas("attendu périmé : 409, rien d'écrit",
    r.status === 409 && apres !== d.sha && gh.fichiers[CHEMIN_DONNEES] === texteAvant && gh.commits.length === commitsAvant);

  // L'export
  gh = fauxGithub();
  d = await donnees(lea.cookie);
  let ctx = fond();
  r = await enregistrer(lea.cookie, d.sha, { titre: "Sans export" }, env(), ctx);
  await Promise.all(ctx.promesses);
  cas("sans l'export, aucun commit", r.status === 200 && gh.git.commits.length === 0 && gh.commits.length === 1);
  ctx = fond();
  d = await donnees(lea.cookie);
  r = await enregistrer(lea.cookie, d.sha, { titre: "Avec export" }, env({ ANNONCES_EXPORT_GIT: "1" }), ctx);
  const shaExport = (await r.json()).sha;
  await Promise.all(ctx.promesses);
  cas("avec l'export, chaque enregistrement commite l'état complet",
    r.status === 200 && gh.git.commits.length === 1 && gh.git.commits[0].message === `Export D1 (version ${shaExport.slice(1)})`
    && CHEMINS_D1.every((c) => gh.git.fichiers[c] === gh.fichiers[c]) && JSON.parse(gh.git.fichiers[CHEMIN_DONNEES]).annonces.find((a) => a.slug === deLea.slug).titre === "Avec export");
  r = await poster("/api/gestion/export", greg.cookie);
  cas("l'export à la demande répond {ok} et commite", r.status === 200 && (await r.json()).ok === true && gh.git.commits.length === 2);

  gh = fauxGithub({ bouger: 2 });
  d = await donnees(lea.cookie);
  ctx = fond();
  r = await enregistrer(lea.cookie, d.sha, { titre: "Export malgré le déploiement" }, env({ ANNONCES_EXPORT_GIT: "1" }), ctx);
  await Promise.all(ctx.promesses);
  cas("la branche qui bouge deux fois : l'export repart de la nouvelle tête et arrive",
    r.status === 200 && gh.git.refus === 2 && gh.git.commits.length === 1 && gh.git.commits[0].parents[0] === "deploiement-2"
    && JSON.parse(gh.git.fichiers[CHEMIN_DONNEES]).annonces.find((a) => a.slug === deLea.slug).titre === "Export malgré le déploiement");

  gh = fauxGithub({ bouger: 5 });
  d = await donnees(lea.cookie);
  ctx = fond();
  const notes = [];
  const erreurOrigine = console.error;
  console.error = (...m) => notes.push(m.join(" "));
  try {
    r = await enregistrer(lea.cookie, d.sha, { titre: "Écrit, pas exporté" }, env({ ANNONCES_EXPORT_GIT: "1" }), ctx);
    const sha = (await r.json()).sha;
    const [export_] = await Promise.all(ctx.promesses);
    cas("une branche qui ne cesse de bouger : l'export échoue, l'écriture D1 reste, l'échec est noté avec sa version",
      r.status === 200 && export_.ok === false && gh.git.commits.length === 0 && annonceD1().titre === "Écrit, pas exporté"
      && notes.some((n) => n.includes(`version ${sha.slice(1)}`)));
    const echec = JSON.parse((await etatDe(ETAT_ECHEC)) ?? "{}");
    cas("l'échec laisse sa trace dans etat : la version, la raison",
      echec.version === sha.slice(1) && echec.raison === "conflit" && !("chemin" in echec) && (await etatDe(ETAT_VERSION)) === null);
    // La branche a déjà refusé trois fois sur cinq : l'export à la demande passe au troisième essai.
    r = await poster("/api/gestion/export", greg.cookie);
    cas("un export réussi ensuite range la version exportée et efface l'échec",
      r.status === 200 && (await r.json()).ok === true && (await etatDe(ETAT_ECHEC)) === null && (await etatDe(ETAT_VERSION)) === sha.slice(1)
      && gh.git.commits.length === 1);
  } finally {
    console.error = erreurOrigine;
  }

  // L'export sans `attendre` (le cadenas du site) : attendu avant que modifierDepot rende.
  // Et une écriture sans changement : pas d'export.
  {
    gh = fauxGithub();
    const avecExport = { source: "d1", db: gh.db, sites: SITES, exportGit: true, branche: "main" };
    r = await modifierDepot(avecExport, githubDeTest, { modifier: async (textes) => {
      const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
      donnees.annonces.find((a) => a.slug === deLea.slug).titre = "Par le cadenas";
      return { fichiers: { [CHEMIN_DONNEES]: versJson(donnees) }, message: "Cadenas", auteur: { name: "Ici" } };
    } });
    cas("sans attendre fourni, l'export est fait quand modifierDepot rend",
      r.statut === 200 && gh.git.commits.length === 1 && JSON.parse(gh.git.fichiers[CHEMIN_DONNEES]).annonces.find((a) => a.slug === deLea.slug).titre === "Par le cadenas");
    const exports = [];
    const tete = (await lire(avecExport, null)).tete;
    r = await modifierDepot({ ...avecExport, attendre: (p) => exports.push(p) }, githubDeTest, { modifier: async (textes) => ({ fichiers: { [CHEMIN_DONNEES]: textes[CHEMIN_DONNEES] }, message: "Rien", auteur: { name: "Ici" } }) });
    cas("une écriture sans changement : 200, la version ne bouge pas, aucun export",
      r.statut === 200 && r.sha === tete && exports.length === 0 && gh.git.commits.length === 1 && gh.commits.length === 1);
  }

  // Deux écritures au même instant (Alix et Grégory), par modifierDepot, sans attendu
  const config = { source: "d1", db: null, sites: SITES, exportGit: false };
  const changerTitre = (titre, compte) => async (textes) => {
    compte.n++;
    const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
    donnees.annonces.find((a) => a.slug === deLea.slug).titre = titre;
    return { fichiers: { [CHEMIN_DONNEES]: versJson(donnees) }, message: "Ici", auteur: { name: "Ici" } };
  };

  gh = fauxGithub();
  config.db = gh.db;
  let compte = { n: 0 };
  gh.concurrente = async () => {
    gh.concurrente = null;
    await gh.ecrireAilleurs((donnees) => { donnees.annonces.find((a) => a.slug === deLea.slug).accroche = "Accroche d'ailleurs"; });
  };
  r = await modifierDepot(config, null, { modifier: changerTitre("Titre d'ici", compte) });
  cas("une écriture concurrente sur la même annonce : rejouée sur l'état neuf, sans écraser l'autre",
    r.statut === 200 && compte.n === 2 && annonceD1().titre === "Titre d'ici" && annonceD1().accroche === "Accroche d'ailleurs"
    && gh.commits.map((c) => c.author.name).join() === "Ailleurs,Ici" && r.sha === (await lire(config, null)).shas[CHEMIN_DONNEES]);

  gh = fauxGithub();
  config.db = gh.db;
  compte = { n: 0 };
  const autre = gh.donnees().annonces.find((a) => a.slug !== deLea.slug && a.slug !== BIEN_ESSAI.slug);
  gh.concurrente = async () => {
    gh.concurrente = null;
    await gh.ecrireAilleurs((donnees) => { donnees.annonces.find((a) => a.slug === autre.slug).accroche = "Ailleurs, sur une autre"; });
  };
  r = await modifierDepot(config, null, { modifier: changerTitre("Du premier coup", compte) });
  cas("sur deux annonces différentes, les deux passent, sans rejouer",
    r.statut === 200 && compte.n === 1 && annonceD1().titre === "Du premier coup" && annonceD1(autre.slug).accroche === "Ailleurs, sur une autre");

  gh = fauxGithub();
  config.db = gh.db;
  compte = { n: 0 };
  let ailleurs = 0;
  const titreAvant = annonceD1().titre;
  gh.concurrente = async () => {
    ailleurs++;
    await gh.ecrireAilleurs((donnees) => { donnees.annonces.find((a) => a.slug === deLea.slug).accroche = "Ailleurs " + ailleurs; });
  };
  r = await modifierDepot(config, null, { modifier: changerTitre("Jamais écrit", compte) });
  gh.concurrente = null;
  cas("une écriture concurrente à chaque essai : 409 au bout de trois, rien d'écrit",
    r.statut === 409 && r.erreur === "Le site est en cours de mise à jour. Réessayez dans une minute." && compte.n === 3 && ailleurs === 3
    && annonceD1().titre === titreAvant && annonceD1().accroche === "Ailleurs 3" && gh.commits.every((c) => c.author.name === "Ailleurs"));

  gh = fauxGithub();
  config.db = gh.db;
  const lu = await lire(config, null);
  gh.concurrente = async () => {
    gh.concurrente = null;
    await gh.ecrireAilleurs((donnees) => { donnees.annonces.find((a) => a.slug === deLea.slug).accroche = "Avant l'attendu"; });
  };
  r = await modifierDepot(config, null, { attendu: lu.shas[CHEMIN_DONNEES], modifier: changerTitre("Refusé", { n: 0 }) });
  cas("avec attendu, une écriture concurrente rend 409 « L'annonce a changé »",
    r.statut === 409 && r.erreur === "L'annonce a changé entre-temps. Rechargez la page." && annonceD1().titre !== "Refusé");
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
