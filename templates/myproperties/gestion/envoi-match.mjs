// Un bien envoyé au client par WhatsApp depuis l'écran Match (module envoi-match, 24.12.2026).
//
// La gestion contrôle, compose le message, garde l'état et l'inscrit dans les Envois ; Alix (le socle) compose la fiche,
// envoie, lit ce que Meta en dit et pousse chaque état ici. Une clé de 32 caractères hexadécimaux relie les deux : la
// même clé ne fait partir qu'un message.
//
//   GET  /clients/correspondances/envoi                      {envois: [{cle, recherche, slug, etat, motif, reponse,
//                                                            quand}]}, le dernier de chaque paire visible au compte
//   GET  /clients/correspondances/envoi?recherche=&slug=     l'aperçu : {texte, telephone, accord, secours, probleme, erreur}
//   POST /clients/correspondances/envoi                      {recherche, slug, telephone?, accord?, texte} →
//                                                            {envoi, recherche}, ou {erreur, champ, probleme, …}
//   POST /clients/correspondances/envoi/etat                 {cle, etat, motif, reponse}, Alix seulement, au nom du
//                                                            compte qui a envoyé
//
// LA CLÉ. Une ligne d'envois_whatsapp par clé, écrite avant l'appel au socle : il pousse parfois un état avant d'avoir
// répondu, et un 404 le lui ferait abandonner. Une paire n'a qu'un envoi en cours : l'insertion ne passe que si aucune
// ligne de la paire n'est ailleurs que « refuse » ou « echec » (une instruction, donc atomique ; deux appels ensemble
// reprennent la même clé). En route ou sans réponse, la même clé repart, vers le même numéro ; après un refus ou un
// échec, une nouvelle. Ni verrou ni transaction pendant l'appel : le socle lit le bien ici avant de répondre.
//
// LES ÉTATS n'avancent que dans l'ordre de RANGS, le même que celui du socle (packs/immobilier/bien_au_client.py), que
// l'état arrive par la réponse du socle ou poussé après. Une exception : un envoi sans réponse que le socle reprend est
// de nouveau en route (reprendre).
//
// LA FICHE. Le numéro et l'accord (sa date) attendent dans la ligne et n'entrent dans la fiche du client que si le socle a
// accepté le numéro : sa réponse, ou un état poussé après une réponse perdue. Une fois par envoi (garde) : une
// correction faite depuis dans la fiche n'est jamais reprise.
//
// REMIS. L'envoi s'inscrit alors dans les Envois du client, une seule fois (la colonne envoi), origine « match », et sa
// relance suit (gestion/envois.mjs) : posée seulement si le module envois est ouvert au compte de la recherche. Fermé,
// l'envoi s'inscrit quand même, comme un « Valider ». « Pas pour moi » se note en retour et arrête la relance.
//
// L'ADRESSE du bien ne sort jamais : un titre qui nomme sa rue ne donne ni texte ni secours, et l'envoi est refusé. Un
// bien masqué, archivé, sans photo, écarté pour ce client, sans titre ou sans commune, de même.
//
// Aucun numéro ni nom au journal. Importé par gestion/clients.mjs et gestion/alix-traiter.mjs, jamais servi.

import { json } from "./serveur.mjs";
import { CLIENT } from "../site.mjs";
import { slugActuel } from "./renommes.mjs";
import { chiffresPrix, plat } from "./vitrine.mjs";
import { ecartees } from "./recherches-d1.mjs";
import { basePartenaires } from "./partenaires.mjs";
import { socle } from "./socle.mjs";
import { cleDuPanneau, compteSigne, COMPTE_SIGNE } from "./alix.mjs";
import { numeroLisible } from "./alix-traiter.mjs";

const ROUTE = "/clients/correspondances/envoi";
const ROUTE_ETAT = ROUTE + "/etat";
export const relevantDeLEnvoiMatch = (route) => route === ROUTE || route === ROUTE_ETAT;

const RECHERCHE = /^r[0-9a-f]{10}$/, SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/, CLE = /^[0-9a-f]{32}$/, MOTIF = /^[a-z_]{1,20}$/;
const RANGS = ["en_route", "incertain", "echec", "envoye", "refuse", "remis"];
const RANG_SQL = `CASE etat ${RANGS.map((e, i) => `WHEN '${e}' THEN ${i}`).join(" ")} END`;
const FINIS = new Set(["refuse", "echec"]); // une nouvelle clé peut partir
const EN_ATTENTE = new Set(["en_route", "incertain"]); // la même clé peut repartir
const CHERCHE_ENCORE = new Set(["active", "en-attente"]); // les recherches que Match montre (gestion/clients.mjs)
const TEXTE_MAX = 1024, VARIABLE_MAX = 300;
const REPONSE_MAX_MS = 40_000; // le socle lit le bien dans la gestion avant de répondre (20 s au plus)
// Le socle dit « incertain » après six minutes ; sans aucune nouvelle de lui (l'appel n'est jamais parti), la gestion le
// dit d'elle-même, pour que « Envoyer » revienne.
const SANS_NOUVELLES_MS = 15 * 60_000;

// Les textes du parcours (docs/superpowers/specs), montrés tels quels par l'écran.
const TEXTES = {
  manquant: "Numéro manquant", indicatif: "Indicatif manquant", numero: "Numéro non valide", equipe: "Votre numéro",
  partenaire: "Numéro d’un partenaire", autre: "Numéro d’un autre contact", accord: "Accord manquant",
  direct: "Contact direct : Non", bien: "Pas parti", statut: "Pas parti", note: "Déjà envoyé", texte: "Message modifié",
  en_route: "En route", incertain: "Sans réponse", envoye: "Envoyé", remis: "Remis", refuse: "Refusé par WhatsApp",
};
const RESERVE = "Réservé à la gestion.";
const PAS_RELIEE = "Alix n'est pas reliée à cette gestion (réglage de MEGGA).";
const COMPTE_NON_RELIE = "Ce compte n'est pas relié à Alix (réglage de MEGGA).";
const SANS_REPONSE = "Alix ne répond pas. Réessayez dans un instant.";
const PAS_POUR_MOI = "Pas pour moi";

const jourDe = (quand) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(quand);
const propre = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

// ─── Le numéro ──────────────────────────────────────────────────

// Le « 0 » national qui suit l'indicatif par erreur (« +33 06 ») se retire pour ces pays ; en Italie, il fait partie du
// numéro. Les longueurs nationales connues : un chiffre de trop ou de moins se voit.
const SANS_ZERO = ["971", "41", "33", "44", "49", "43", "32", "31"];
const NATIONAUX = { 41: /^[2-9]\d{8}$/, 33: /^[1-9]\d{8}$/, 34: /^[5-9]\d{8}$/, 971: /^[2-9]\d{7,8}$/ };

/**
 * Le lecteur de numéro de l'envoi, d'après le tableau du parcours : {telephone, chiffres, probleme}. `telephone` : en
 * forme internationale (« +41 79 000 11 11 ») s'il est prêt, sinon tel qu'écrit. `chiffres` : internationaux, vide s'il
 * n'est pas prêt. `probleme` : null, « indicatif » ou « numero » ; un champ vide n'en a pas. Les autres lecteurs de la
 * gestion (chiffres et numeroLisible de gestion/alix-traiter.mjs, app/socle.js) ne changent pas.
 */
export function lireNumero(brut) {
  // Les signes invisibles d'un numéro collé (sens d'écriture, jonction) partent ; les espaces et tirets rares se rangent.
  const ecrit = propre(String(brut ?? "").replace(/\p{Cf}/gu, "").replace(/\p{Pd}/gu, "-"));
  const non = (probleme) => ({ telephone: ecrit, chiffres: "", probleme });
  if (!ecrit) return non(null);
  if (!/^\+?[\d\s().\/-]+$/.test(ecrit)) return non("numero"); // une lettre, un second « + »
  // « +41 (0)79 » : ce zéro ne se compose pas depuis l'étranger, sauf en Italie.
  const c = (/^(?:\+|00)\s*39/.test(ecrit) ? ecrit : ecrit.replace("(0)", "")).replace(/\D/g, "");
  const oui = (d) => (/^[1-9]\d{7,14}$/.test(d) ? { telephone: numeroLisible("+" + d), chiffres: d, probleme: null } : non("numero"));
  if (ecrit.startsWith("+") || c.startsWith("00")) {
    let d = ecrit.startsWith("+") ? c : c.slice(2);
    const pays = SANS_ZERO.find((p) => d.startsWith(p));
    if (pays && d[pays.length] === "0") d = pays + d.slice(pays.length + 1);
    const connu = Object.keys(NATIONAUX).find((p) => d.startsWith(p));
    return connu && !NATIONAUX[connu].test(d.slice(connu.length)) ? non("numero") : oui(d);
  }
  // Un mobile suisse : 075 à 079, dix chiffres. Écrit deux par deux, il est à la française : l'indicatif manque.
  if (/^07[5-9]/.test(c)) {
    if (c.length !== 10) return non("numero");
    return /^\d{2}([\s.\/-]\d{2}){4}$/.test(ecrit) ? non("indicatif") : oui("41" + c.slice(1));
  }
  return non(c.length >= 9 && c.length <= 11 ? "indicatif" : "numero");
}

/** Le numéro rangé dans une fiche est-il celui-ci (chiffres internationaux) ? Une fiche peut le porter sans indicatif, ou
 *  en porter deux. */
function memeNumero(range, chiffres) {
  return [range, ...String(range || "").split(/[/;,]|\s(?:ou|et)\s/)].some((t) => {
    const lu = lireNumero(t);
    if (lu.chiffres) return lu.chiffres === chiffres;
    const national = String(t || "").replace(/\D/g, "").replace(/^0+/, "");
    return national.length >= 8 && chiffres.endsWith(national) && chiffres.length - national.length <= 3;
  });
}

const memePersonne = (a, b) => plat(`${a.prenom} ${a.nom}`) === plat(`${b.prenom} ${b.nom}`);

/** À qui est déjà ce numéro : le texte de l'erreur, ou null. Tous les courtiers sont lus ; le nom d'un contact ne sort que
 *  s'il est du même courtier que la recherche. Deux recherches de la même personne peuvent partager un numéro. */
async function numeroPris(env, base, r, chiffres) {
  const { results: contacts } = await base.prepare("SELECT courtier, prenom, nom, telephone FROM recherches WHERE telephone <> '' AND id <> ?").bind(r.id).all();
  const pris = contacts.filter((c) => !memePersonne(c, r.client) && memeNumero(c.telephone, chiffres));
  if (pris.length) {
    const nomme = pris.find((c) => c.courtier === r.courtier);
    return nomme ? `Numéro de ${propre(`${nomme.prenom} ${nomme.nom}`)}` : TEXTES.autre;
  }
  const { results: partenaires } = await (await basePartenaires(env)).prepare("SELECT telephone FROM partenaires WHERE telephone <> ''").all();
  return partenaires.some((p) => memeNumero(p.telephone, chiffres)) ? TEXTES.partenaire : null;
}

// ─── Le message ─────────────────────────────────────────────────

/** Le prix tel que le message l'écrit : « 6 800 000 CHF », « 16 500 CHF par mois » (espaces insécables), « prix sur
 *  demande » sans montant ; un prix d'une autre forme reste tel quel. */
export function prixDuMessage(prix) {
  const ecrit = propre(prix);
  if (!/\d/.test(ecrit)) return "prix sur demande";
  if (!/^(?:CHF|EUR|AED)\s\d[\d’'\s]*(?:\.-)?(?:\s?\/\s?(?:mois|semaine|jour|an))?$/.test(ecrit)) return ecrit;
  const { montant, devise, periode } = chiffresPrix(ecrit);
  return `${String(montant).replace(/\B(?=(\d{3})+$)/g, "\u00a0")}\u00a0${devise}${periode ? ` par ${periode}` : ""}`;
}

// La rue d'une adresse et son nom dans un texte : la règle du socle (rue_de et nomme_la_rue, packs/immobilier/annonces.py),
// qui refuse de même un texte qui la nomme. Les mots de voie à leur forme pleine, en tête (« Chemin X 12 ») ou en fin
// d'adresse (« 12 X Road ») ; une partie sans mot de voie ni numéro est un quartier.
const VOIES = { chemin: "chemin", ch: "chemin", route: "route", rte: "route", rue: "rue", avenue: "avenue", av: "avenue", boulevard: "boulevard",
  bd: "boulevard", quai: "quai", place: "place", pl: "place", allee: "allee", impasse: "impasse", imp: "impasse", promenade: "promenade",
  prom: "promenade", sentier: "sentier", rampe: "rampe", passage: "passage", square: "square", esplanade: "esplanade", montee: "montee",
  via: "via", calle: "calle", avenida: "avenida", camino: "camino", paseo: "paseo" };
const VOIES_EN = { road: "road", rd: "road", street: "street", avenue: "avenue", ave: "avenue", lane: "lane", drive: "drive", way: "way",
  close: "close", crescent: "crescent", boulevard: "boulevard", place: "place" };
const PLEINES = new Set(Object.values(VOIES)), PLEINES_EN = new Set(Object.values(VOIES_EN));
const ARTICLES = new Set(["de", "du", "des", "la", "le", "les", "l", "d", "del", "el"]);
const CANTONS = new Set("ge vd vs ne fr be zh ti ju lu zg sz bs bl so ag tg sg gr sh ar ai gl nw ow ur".split(" "));
const NOMS_COURANTS = new Set(("suisse bellevue lac parc port mont bois plage mer soleil jardin jardins village eglise gare centre ville vignes vigne "
  + "colline foret pont chateau moulin source fontaine rhone leman alpes jura montagne campagne lake park sea beach garden hill church station "
  + "bridge mar playa golf marina").split(" "));
const aPlat = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
const jetons = (t) => (aPlat(t).match(/[a-z]+|\d+/g) || []).map((m) => (Object.hasOwn(VOIES, m) ? VOIES[m] : Object.hasOwn(VOIES_EN, m) ? VOIES_EN[m] : m));

function faconsDeLaRue(adresse, commune) {
  const deLaCommune = new Set(aPlat(commune).match(/[a-z]+/g) || []);
  const parties = [];
  for (const p of String(adresse ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
    // « 12, chemin X » : le numéro seul se joint à la partie qui suit.
    if (parties.length && /^\d{1,4}\s*(?:[a-z]|bis|ter)?$/.test(aPlat(parties.at(-1)))) parties[parties.length - 1] += " " + p;
    else parties.push(p);
  }
  const facons = new Set();
  for (const p of parties) {
    let j = jetons(p);
    if (j.length > 1 && CANTONS.has(j.at(-1))) j = j.slice(0, -1);
    if (!j.length || (/^\d{4,5}$/.test(j[0]) && j.length > 1 && !j.some((x) => PLEINES.has(x)))) continue; // le code postal et la commune
    const mots = [];
    let numero = false, apres = false;
    for (const x of j) {
      if (/^\d+$/.test(x)) {
        if (mots.length && x.length >= 4) break;
        numero = apres = true;
        continue;
      }
      const suffixe = apres && (x === "bis" || x === "ter" || x.length === 1);
      apres = false;
      if (!suffixe) mots.push(x);
    }
    if (!mots.length || mots.every((m) => deLaCommune.has(m) || ARTICLES.has(m))) continue;
    const enTete = PLEINES.has(mots[0]), enFin = mots.length > 1 && PLEINES_EN.has(mots.at(-1));
    if (!enTete && !enFin && !numero) continue;
    if (mots.every((m) => PLEINES.has(m) || PLEINES_EN.has(m) || ARTICLES.has(m))) continue;
    facons.add(mots.join(" "));
    const nom = enTete ? mots.slice(1) : enFin ? mots.slice(0, -1) : [];
    if (nom.length && !ARTICLES.has(nom[0]) && nom.join("").length >= 4 && !(nom.length === 1 && NOMS_COURANTS.has(nom[0]))) facons.add(nom.join(" "));
  }
  return [...facons];
}

/** Ce texte nomme-t-il la rue de cette adresse ? */
export function nommeLaRue(texte, adresse, commune) {
  const lu = ` ${jetons(texte).join(" ")} `;
  return faconsDeLaRue(adresse, commune).some((f) => lu.includes(` ${f} `));
}

// Un prénom ou un titre qui porterait un lien ou une adresse ferait passer un autre message sous le nom de l'agence.
const LIEN = /:\/\/|www\.|@|\.(?:com|ch|fr|net|org|io|me|ly|info|biz)\b/i;

const aQui = (c) => propre(c.prenom) || propre(`${c.civilite === "madame" ? "Madame" : c.civilite === "monsieur" ? "Monsieur" : ""} ${c.nom}`);

/** Le message d'un bien à un client, composé ici et nulle part ailleurs : {variables, texte, secours}, ou null si rien ne
 *  doit sortir. Le texte est celui du modèle Meta « bien », mot pour mot ; `secours` : sans la phrase des boutons. Le bien
 *  tient dans une seule variable (Meta refuse deux variables que seule une virgule sépare) ; la commune ne s'y répète pas
 *  quand le titre la dit déjà. */
function composer(client, bien) {
  if (!bien || !(bien.photos || []).length) return null;
  const prenom = aQui(client), titre = propre(bien.titre), commune = propre(bien.localite);
  if (!prenom || !titre || !commune || /\d/.test(prenom) || LIEN.test(prenom) || LIEN.test(titre)) return null;
  const dite = ` ${jetons(titre).join(" ")} `.includes(` ${jetons(commune).join(" ")} `);
  const variables = [prenom, [titre, ...(dite ? [] : [commune]), prixDuMessage(bien.prix)].join(", ")];
  if (variables.some((v) => v.length > VARIABLE_MAX)) return null;
  const secours = `Bonjour ${prenom}, un bien correspond à la recherche que vous avez confiée à ${CLIENT.nom} : ${variables[1]}.`;
  const texte = `${secours} Touchez le bouton pour recevoir la fiche.`;
  return texte.length > TEXTE_MAX || nommeLaRue(texte, bien.adresse, commune) ? null : { variables, texte, secours };
}

// ─── La base ────────────────────────────────────────────────────

const etatVu = (l) => (l.etat === "en_route" && Date.now() - Date.parse(l.maj) > SANS_NOUVELLES_MS ? "incertain" : l.etat);
const envoiVu = (l) => ({ cle: l.cle, recherche: l.recherche, slug: slugActuel(l.slug), etat: etatVu(l), motif: l.motif, reponse: l.reponse, quand: l.maj });
const lireCle = (db, cle) => db.prepare("SELECT * FROM envois_whatsapp WHERE cle = ?").bind(cle).first();
const dernierDeLaPaire = (db, recherche, slug) =>
  db.prepare("SELECT * FROM envois_whatsapp WHERE recherche = ? AND slug = ? ORDER BY rowid DESC LIMIT 1").bind(recherche, slug).first();

/** Le dernier envoi de chaque paire, des recherches d'un courtier ou de toutes (null). */
export async function derniersEnvoisWhatsapp(db, courtier) {
  const { results } = await db.prepare(`SELECT w.* FROM envois_whatsapp w JOIN recherches r ON r.id = w.recherche
    WHERE (?1 IS NULL OR r.courtier = ?1) ORDER BY w.rowid`).bind(courtier).all();
  return [...new Map(results.map((l) => [l.recherche + " " + slugActuel(l.slug), envoiVu(l)])).values()];
}

/** Les paires « recherche slug » dont le message est en route, sans réponse, envoyé ou remis : elles ne sont plus à traiter. */
export async function pairesEnvoyees(db, courtier) {
  return new Set((await derniersEnvoisWhatsapp(db, courtier)).filter((e) => !FINIS.has(e.etat)).map((e) => e.recherche + " " + e.slug));
}

/** La ligne de l'envoi en cours de la paire : la nôtre, ou celle qui l'était déjà. */
async function reserver(db, { recherche, slug, courtier, numero, accord }) {
  const cle = Array.from(crypto.getRandomValues(new Uint8Array(16)), (o) => o.toString(16).padStart(2, "0")).join("");
  const maintenant = new Date().toISOString();
  const finis = [...FINIS].map((e) => `'${e}'`).join(", ");
  await db.prepare(`INSERT INTO envois_whatsapp (cle, recherche, slug, courtier, etat, quand, maj, numero, accord)
    SELECT ?1, r.id, ?3, ?4, 'en_route', ?5, ?5, ?6, ?7 FROM recherches r
    WHERE r.id = ?2 AND NOT EXISTS (SELECT 1 FROM envois_whatsapp WHERE recherche = ?2 AND slug = ?3 AND etat NOT IN (${finis}))`)
    .bind(cle, recherche, slug, courtier, maintenant, numero, accord).run();
  const ligne = await db.prepare(`SELECT * FROM envois_whatsapp WHERE recherche = ? AND slug = ? AND etat NOT IN (${finis}) ORDER BY rowid DESC LIMIT 1`)
    .bind(recherche, slug).first();
  return { ligne, neuve: ligne?.cle === cle };
}

const avancer = (db, cle, etat, motif) => db.prepare(`UPDATE envois_whatsapp SET etat = ?1, motif = ?2, maj = ?3 WHERE cle = ?4 AND ${RANG_SQL} < ?5`)
  .bind(etat, motif, new Date().toISOString(), cle, RANGS.indexOf(etat));

/** Un envoi sans réponse que le socle vient de reprendre est de nouveau en route, si aucun état n'est arrivé depuis la
 *  lecture de la ligne. Seul retour en arrière permis : cet « incertain » venait de la gestion, qui n'avait rien reçu. */
const reprendre = (db, ligne) => db.prepare("UPDATE envois_whatsapp SET etat = 'en_route', maj = ? WHERE cle = ? AND etat IN ('en_route', 'incertain') AND maj = ?")
  .bind(new Date().toISOString(), ligne.cle, ligne.maj);

/** Le numéro et l'accord de l'envoi dans la fiche du client, une seule fois. */
const garder = (db, ligne) => [
  db.prepare(`UPDATE recherches SET telephone = ?1, modifie = ?2, accord_whatsapp = COALESCE(accord_whatsapp, (SELECT accord FROM envois_whatsapp WHERE cle = ?3))
    WHERE id = (SELECT recherche FROM envois_whatsapp WHERE cle = ?3 AND garde = 0)`).bind(numeroLisible("+" + ligne.numero), new Date().toISOString(), ligne.cle),
  db.prepare("UPDATE envois_whatsapp SET garde = 1, accord = NULL WHERE cle = ? AND garde = 0").bind(ligne.cle),
];

/** Retire une ligne dont rien n'est parti ; une ligne que le socle a fait avancer entre-temps reste. */
const retirer = (db, cle) => db.prepare("DELETE FROM envois_whatsapp WHERE cle = ? AND etat = 'en_route' AND garde = 0").bind(cle).run();

/** L'envoi remis inscrit dans les Envois du client, une seule fois, puis la réponse du client dessus. Rejoué sans effet. */
async function inscrire(db, ligne, reference) {
  const envoye = jourDe(new Date(ligne.quand)), aInscrire = "(SELECT recherche FROM envois_whatsapp WHERE cle = ?1 AND etat = 'remis' AND envoi IS NULL)";
  const ordres = [
    db.prepare(`INSERT INTO envois (recherche, reference, slug, envoye, retour, origine) SELECT id, ?2, ?3, ?4, '', 'match' FROM recherches WHERE id = ${aInscrire}`)
      .bind(ligne.cle, reference, slugActuel(ligne.slug), envoye),
    db.prepare(`UPDATE recherches SET modifie = ?2, dernier_contact = CASE WHEN dernier_contact IS NULL OR dernier_contact < ?3 THEN ?3 ELSE dernier_contact END
      WHERE id = ${aInscrire}`).bind(ligne.cle, new Date().toISOString(), envoye),
    // Dans le même lot, l'envoi qui vient de s'écrire a le plus grand numéro.
    db.prepare("UPDATE envois_whatsapp SET envoi = (SELECT MAX(id) FROM envois) WHERE cle = ? AND etat = 'remis' AND envoi IS NULL").bind(ligne.cle),
  ];
  // Le retour écrit par le courtier reste ; seul « Pas pour moi », posé ici, se retire quand le client demande la fiche.
  if (ligne.reponse === "non") {
    ordres.push(db.prepare("UPDATE envois SET retour = ?2, repondu = COALESCE(repondu, ?3) WHERE id = (SELECT envoi FROM envois_whatsapp WHERE cle = ?1) AND retour = ''")
      .bind(ligne.cle, PAS_POUR_MOI, jourDe(new Date())));
  } else if (ligne.reponse === "fiche") {
    ordres.push(db.prepare("UPDATE envois SET retour = '', repondu = NULL WHERE id = (SELECT envoi FROM envois_whatsapp WHERE cle = ?1) AND retour = ?2").bind(ligne.cle, PAS_POUR_MOI));
  }
  await db.batch(ordres);
}

// ─── Les routes ─────────────────────────────────────────────────

/** `ctx` : {config, base, donnees, lire, rendre, relancer, plein, attendre} de gestion/clients.mjs. `lire(id)` rend la recherche
 *  telle que rangée si la session peut la voir, sinon null ; `rendre(id, donnees)`, celle que l'écran reçoit ;
 *  `plein(id)`, l'erreur d'un client qui a trop d'envois, ou null. */
export async function envoiMatchRoute(request, env, route, session, ctx) {
  const deAlix = session.via === "alix", methode = request.method;
  if (route === ROUTE_ETAT) {
    if (methode !== "POST") return json({ erreur: "Introuvable." }, 404);
    return deAlix ? etatPousse(request, session, ctx) : json({ erreur: "Réservé à Alix." }, 403);
  }
  if (deAlix) return json({ erreur: RESERVE }, 403);
  if (methode === "POST") return envoyer(request, env, session, ctx);
  if (methode !== "GET") return json({ erreur: "Introuvable." }, 404);
  const q = new URL(request.url).searchParams;
  if (!q.has("recherche") && !q.has("slug")) return json({ envois: await derniersEnvoisWhatsapp(ctx.base, session.role === "admin" ? null : session.courtier) });
  return apercu(env, ctx, q.get("recherche"), q.get("slug"));
}

/** La recherche, le bien et le message d'une paire : {r, slug, bien, message, donnees}, ou {refus}. */
async function lirePaire(ctx, recherche, slugRecu) {
  if (typeof recherche !== "string" || !RECHERCHE.test(recherche) || typeof slugRecu !== "string" || !SLUG.test(slugRecu)) return { refus: json({ erreur: "Requête illisible." }, 400) };
  const slug = slugActuel(slugRecu);
  const r = await ctx.lire(recherche);
  if (!r) return { refus: json({ erreur: "Recherche introuvable." }, 404) };
  const donnees = await ctx.donnees();
  const bien = donnees.annonces.find((a) => a.slug === slug);
  if (!bien && !(donnees.masquees || []).some((a) => a.slug === slug)) return { refus: json({ erreur: "Annonce introuvable." }, 404) };
  const ecarte = (await ecartees(ctx.base, [r.id])).has(r.id + " " + slug);
  return { r, slug, donnees, message: ecarte ? null : composer(r.client, bien) };
}

async function apercu(env, ctx, recherche, slugRecu) {
  const { refus, r, slug, message } = await lirePaire(ctx, recherche, slugRecu);
  if (refus) return refus;
  const dernier = await dernierDeLaPaire(ctx.base, r.id, slug), attend = dernier && EN_ATTENTE.has(dernier.etat);
  // Un envoi en attente ne change pas de numéro ; sinon celui de la fiche, à défaut celui du dernier essai, s'il n'y est
  // jamais entré : un numéro retiré de la fiche depuis ne revient pas.
  const essaye = dernier ? "+" + dernier.numero : "";
  const n = lireNumero(attend ? essaye : r.client.telephone || (dernier?.garde ? "" : essaye));
  let probleme = n.probleme, erreur = n.probleme && TEXTES[n.probleme];
  if (r.client.direct === false) { probleme = "direct"; erreur = TEXTES.direct; }
  else if (n.chiffres && (erreur = await numeroPris(env, ctx.base, r, n.chiffres))) probleme = "autre";
  return json({
    texte: message?.texte ?? null, telephone: n.telephone, accord: !!(r.client.accordWhatsapp || (attend && dernier.accord)),
    secours: message?.secours ?? null, probleme, erreur: erreur || null,
  });
}

const refuser = (statut, champ, probleme, erreur = TEXTES[probleme], plus = {}) => json({ erreur, champ, probleme, ...plus }, statut);
const dejaLa = (ligne, champ = null) => refuser(409, champ, "etat", TEXTES[etatVu(ligne)], { envoi: envoiVu(ligne) });

async function envoyer(request, env, session, ctx) {
  const corps = await request.json().catch(() => null);
  if (!corps || typeof corps !== "object" || typeof corps.texte !== "string" || (corps.telephone != null && typeof corps.telephone !== "string")) {
    return json({ erreur: "Requête illisible." }, 400);
  }
  const { refus, r, slug, donnees, message } = await lirePaire(ctx, corps.recherche, corps.slug);
  if (refus) return refus;
  if (r.client.direct === false) return refuser(400, null, "direct");
  const dernier = await dernierDeLaPaire(ctx.base, r.id, slug), attend = dernier && EN_ATTENTE.has(dernier.etat);
  // Déjà parti, ou en attente sous un autre compte : sa clé est liée au compte qui l'a envoyée.
  if (dernier && !FINIS.has(dernier.etat) && (!attend || dernier.courtier !== session.courtier)) return dejaLa(dernier);
  // Un écran ouvert avant : le bien a été noté envoyé, ou la recherche suspendue ou conclue, depuis un autre appareil ou par
  // Alix. Rien ne part, et l'écran reçoit la recherche telle qu'elle est. Un envoi sans réponse, lui, se reprend.
  if (!attend) {
    const reference = [...donnees.annonces, ...(donnees.masquees || [])].find((a) => a.slug === slug)?.reference;
    const note = (r.envois || []).some((e) => slugActuel(e.slug || "") === slug || (reference && e.reference === reference));
    const perime = note ? "note" : CHERCHE_ENCORE.has(r.suivi?.statut || "active") ? null : "statut";
    if (perime) return refuser(409, null, perime, TEXTES[perime], { recherche: await ctx.rendre(r.id, donnees) });
  }

  const n = lireNumero(corps.telephone ?? (attend ? "+" + dernier.numero : r.client.telephone));
  if (!n.telephone) return refuser(400, "telephone", "manquant");
  if (n.probleme) return refuser(400, "telephone", n.probleme);
  if (attend && dernier.numero !== n.chiffres) return dejaLa(dernier, "telephone");
  // WhatsApp a déjà dit que ce numéro ne reçoit pas le message : le même ne repart pas pour ce bien.
  if (dernier && !attend && dernier.motif === "numero" && dernier.numero === n.chiffres) {
    return refuser(400, "telephone", "numero", dernier.etat === "refuse" ? TEXTES.refuse : TEXTES.numero);
  }
  const pris = await numeroPris(env, ctx.base, r, n.chiffres);
  if (pris) return refuser(400, "telephone", "autre", pris);
  if (!r.client.accordWhatsapp && corps.accord !== true && !(attend && dernier.accord)) return refuser(400, "accord", "accord");
  if (!message) return refuser(400, null, "bien");
  if (propre(corps.texte) !== propre(message.texte)) return refuser(409, null, "texte", TEXTES.texte, { texte: message.texte, secours: message.secours });
  const plein = await ctx.plein(r.id);
  if (plein) return json({ erreur: plein }, 400);
  const s = socle(env), clePanneau = s && cleDuPanneau(env, s.cle);
  if (!clePanneau) return json({ erreur: PAS_RELIEE }, 503);
  if (!COMPTE_SIGNE.test(session.courtier)) return json({ erreur: COMPTE_NON_RELIE }, 502);

  const { ligne, neuve } = await reserver(ctx.base, {
    recherche: r.id, slug, courtier: session.courtier, numero: n.chiffres, accord: r.client.accordWhatsapp ? null : jourDe(new Date()),
  });
  if (!ligne) return json({ erreur: "Recherche introuvable." }, 404);
  // Un autre appel a pris la place entre-temps.
  if (!EN_ATTENTE.has(ligne.etat) || ligne.courtier !== session.courtier) return dejaLa(ligne);
  if (ligne.numero !== n.chiffres) return dejaLa(ligne, "telephone");

  // Jusqu'au bout même si l'onglet se ferme.
  const suite = partir(ctx, { s, clePanneau, session, ligne, neuve, donnees, corps: {
    cle: ligne.cle, slug, numero: "+" + n.chiffres, langue: "fr",
    variables: message.variables, texte: message.texte,
  } });
  ctx.attendre(suite.then(() => {}, () => {}));
  return suite;
}

/** Ce que le socle répond à cet envoi : {etat, motif}, {statut} (il l'a refusé, rien n'est parti), ou null (on ne sait pas). */
async function demanderAuSocle({ s, clePanneau, session, corps }) {
  const brut = JSON.stringify(corps);
  try {
    const rep = await fetch(`${s.base}/site/${s.client}/match`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${s.cle}`,
        "x-gestion-compte": await compteSigne(clePanneau, session.courtier, "POST", "/site/match", brut),
        "content-type": "application/json",
      },
      body: brut,
      redirect: "manual", // la clé ne suit jamais une redirection
      signal: AbortSignal.timeout(REPONSE_MAX_MS),
    });
    if (rep.status >= 400 && rep.status < 500) return { statut: rep.status };
    const j = rep.status === 200 ? await rep.json() : null;
    if (RANGS.includes(j?.etat)) return { etat: j.etat, motif: MOTIF.test(j.motif ?? "") ? j.motif : null };
    console.error("envoi depuis Match : réponse du socle illisible", rep.status);
  } catch (e) {
    console.error("envoi depuis Match : socle sans réponse", e?.name ?? "");
  }
  return null;
}

async function partir(ctx, envoi) {
  const { base } = ctx, { ligne, neuve, donnees, session } = envoi;
  const rep = await demanderAuSocle(envoi);
  if (rep?.statut) {
    console.error("envoi depuis Match : refusé par le socle", rep.statut);
    // Une clé reprise a pu partir au premier essai : sa ligne reste.
    if (neuve) await retirer(base, ligne.cle);
    return rep.statut === 429 ? json({ erreur: SANS_REPONSE }, 429) : json({ erreur: rep.statut === 403 || rep.statut === 404 ? COMPTE_NON_RELIE : SANS_REPONSE }, 502);
  }
  if (rep?.etat === "echec" && (rep.motif === "equipe" || rep.motif === "partenaire")) {
    await base.prepare("DELETE FROM envois_whatsapp WHERE cle = ? AND etat IN ('en_route', 'incertain')").bind(ligne.cle).run();
    return refuser(400, "telephone", "autre", TEXTES[rep.motif]);
  }
  const { etat, motif } = rep || { etat: "incertain", motif: null };
  // Un numéro que le socle refuse n'entre pas dans la fiche ; sans réponse, un état poussé dira s'il l'a accepté.
  const accepte = rep && !(etat === "echec" && (motif === "numero" || motif === "bloque"));
  await base.batch([etat === "en_route" ? reprendre(base, ligne) : avancer(base, ligne.cle, etat, motif), ...(accepte ? garder(base, ligne) : [])]);
  if (etat === "remis") await suivreRemis(ctx, ligne.cle, donnees);
  const [lue, recherche] = [await lireCle(base, ligne.cle), await ctx.rendre(ligne.recherche, donnees)];
  // Le client effacé pendant l'appel.
  if (!lue || !recherche) return json({ erreur: "Recherche introuvable." }, 404);
  return json({ envoi: envoiVu(lue), recherche });
}

async function suivreRemis(ctx, cle, lues = null) {
  const ligne = await lireCle(ctx.base, cle);
  if (ligne?.etat !== "remis") return;
  const donnees = lues || await ctx.donnees(), slug = slugActuel(ligne.slug);
  const bien = [...donnees.annonces, ...(donnees.masquees || [])].find((a) => a.slug === slug);
  await inscrire(ctx.base, ligne, bien?.reference || "");
  await ctx.relancer(ligne.recherche, donnees);
}

/** Un état poussé par le socle. Rejoué, il ne change rien ; un échec ici le fait repousser un quart d'heure plus tard. */
async function etatPousse(request, session, ctx) {
  const corps = await request.json().catch(() => null);
  if (!corps || typeof corps !== "object" || typeof corps.cle !== "string" || !CLE.test(corps.cle) || !RANGS.includes(corps.etat)
    || (corps.motif != null && !MOTIF.test(corps.motif)) || ![null, undefined, "fiche", "non"].includes(corps.reponse)) return json({ erreur: "Requête illisible." }, 400);
  const { base } = ctx, ligne = await lireCle(base, corps.cle);
  // Ce texte-là, le socle le reconnaît (bien_au_client.py, ENVOI_INCONNU) : il abandonne l'état, et le garde pour tout autre 404.
  if (!ligne || ligne.courtier !== session.courtier) return json({ erreur: "Envoi introuvable." }, 404);
  await base.batch([
    avancer(base, ligne.cle, corps.etat, corps.motif ?? null),
    ...(corps.reponse ? [base.prepare("UPDATE envois_whatsapp SET reponse = ? WHERE cle = ?").bind(corps.reponse, ligne.cle)] : []),
    ...garder(base, ligne), // le socle ne pousse que ce qu'il a accepté
  ]);
  await suivreRemis(ctx, ligne.cle);
  const { etat, motif, reponse } = (await lireCle(base, ligne.cle)) || ligne;
  return json({ etat, motif, reponse });
}
