// Les recherches des clients de Greg, et ce qui ne regarde que l'agence sur
// chaque bien : son propriétaire, et avec qui il est partagé s'il n'est pas en
// direct (Greg, 15.11.2026, validé par Julien).
//
// Des données personnelles : jamais dans le dépôt (config/ est publié avec le
// site), jamais sur les sites, jamais vers un visiteur ou un partenaire. Les
// recherches sont dans leur propre base, Cloudflare D1 « fsp-recherches »
// (Greg, 22.11.2026 : une colonne par donnée, le suivi, les biens envoyés ;
// gestion/recherches-d1.mjs). Le privé des biens reste dans R2, chiffré
// (AES-GCM, clé tirée de GESTION_SECRET), sous « acces/clients.json », que le
// worker ne sert jamais (le « / » de « acces/… » est refusé par fichier() de
// _worker.js), comme les mots de passe (gestion/acces.mjs).
//
// Importé par gestion/actions.mjs, jamais servi. Mêmes appelants que le reste
// de la gestion : l'application (cookie) et Alix (clé, Greg et Julien seulement).
//
//   GET    /api/gestion/clients                         les recherches visibles (avec les biens qui
//                                                       leur correspondent) et le privé des biens
//   POST   /api/gestion/clients/recherches               {client, criteres, suivi, notes?, notes_de?} → une recherche
//   PUT    /api/gestion/clients/recherches/<id>          les champs donnés remplacent les anciens ; notes : voir plus bas
//   DELETE /api/gestion/clients/recherches/<id>          (et ses envois ; les liens des notes se détachent)
//   GET    /api/gestion/clients/recherches/<id>/biens    les biens qui lui correspondent
//   POST   /api/gestion/clients/recherches/<id>/envois   {reference | slug, date?, retour?, repondu?, rappel?, origine?}
//                                                       un bien envoyé au client : slug, un bien de la gestion ; reference,
//                                                       160 signes ; date, jamais dans le futur ; 200 envois au plus par
//                                                       client. origine : « match » ou « alix » (un envoi remis après
//                                                       « Annuler »), sinon « gestion » ; Alix : toujours « alix ». Avec
//                                                       le module envois, un envoi sans réponse porte sa relance jusqu'à
//                                                       WhatsApp (gestion/envois.mjs) ; sans lui, rappel est ignoré
//   PUT    /api/gestion/clients/recherches/<id>/envois/<n>  {retour?, repondu?, rappel?} ; repondu : true (aujourd'hui) ou
//                                                       false, le client a répondu même sans texte ; rappel : le jour de
//                                                       relance choisi (AAAA-MM-JJ), null pour revenir aux quatre jours
//   DELETE /api/gestion/clients/recherches/<id>/envois/<n>  l'envoi retiré (« Valider » annulé, dans Match)
//   POST   /api/gestion/clients/envois                 module envois : {recherche | client: {prenom, nom}, reference | slug,
//                                                       date?, rappel?} un envoi saisi à la main ; un nouveau nom devient
//                                                       une recherche sans critère (origine « envois »), qui ne répond à
//                                                       aucun bien tant que Greg ne lui en donne pas. → 201 {recherche, envoi}
//   GET    /api/gestion/clients/correspondances          Match : chaque paire recherche et bien qui se correspondent,
//                                                       {recherche, slug, apparue, vue, ecartee}, la plus récente d'abord
//   PUT    /api/gestion/clients/correspondances          {paires: [[recherche, slug]], vue?: true, ecartee?: true|false}
//   GET    /api/gestion/annonces/<slug>/prive            {proprietaire, partage, commission, recherches}
//   PUT    /api/gestion/annonces/<slug>/prive            {proprietaire?, partage?, commission?} (commission : en %, vide si inconnue)
//
// Les pièces internes d'un bien (Greg, 10.12.2026, gestion/pieces.mjs) vivent aussi ici, dans le privé du bien :
// biens[<slug>].pieces = [{ fichier, titre, type, poids, date }], leurs octets dans R2 sous « interne/<slug>/<fichier> »
// (jamais servi : le worker des sites refuse tout nom avec « / »). GET …/prive les rend, avec leur libellé (« genre ») ;
// Alix ne les voit pas, ni là ni dans GET /clients.
//
// « notes » (l'ancien champ Notes de la fiche, étape 2 de l'espace Notes) passe dans les notes (gestion/notes-d1.mjs),
// après l'écriture de la recherche. Depuis la gestion, il remplace le texte de la note de la fiche (f + id de la
// recherche), sans version ; il la crée si elle manque ; vide, il la met à la corbeille. Depuis Alix, un texte non vide
// crée une nouvelle note liée au client, origine whatsapp_texte, auteur alix, sans toucher la fiche ; le même texte
// rejoué sur la même recherche rend la note déjà créée (clé dérivée du texte, en attendant la clé wamid de l'étape 3).
// Avec « notes_de: "visiteur" » (POST et PUT, pris en compte d'Alix seulement), le texte vient de ce qu'un visiteur
// inconnu a dit de sa recherche : la note a pour auteur « visiteur », pas « alix », et sa clé porte cette provenance.
// 100 000 caractères au plus : 400 au-delà, avant toute écriture. La note appartient au compte de la recherche. La
// recherche rendue est relue après la note : son « notes » est la copie de la note de la fiche.
//
// Les droits : un courtier voit ses recherches, un admin toutes ; le privé d'un
// bien suit les droits sur le bien (peutModifier).
//
// La correspondance suit la règle « plus ou moins » de la vitrine
// (gestion/vitrine.mjs, ecartBien), sur tous les biens de l'agence, masqués
// exceptés : la fourchette de budget (90 % du minimum à 110 % du maximum), la
// même famille de type, au moins les chambres demandées et 85 % de la surface.
// Les communes ou zones se lisent dans la commune et le quartier du bien.
// Les chambres sans marge (Greg, 18.12.2026 : deux demandées, une ne va pas) ;
// la vitrine publique garde sa marge d'une chambre. Une fourchette de chambres
// (chambres à chambresMax, Greg, 21.12.2026) écarte aussi les biens au-dessus.

import { CHEMIN_DONNEES, lire } from "./depot.mjs";
import { json, peutModifier } from "./serveur.mjs";
import { socle, versSocle } from "./socle.mjs";
import { coffre } from "./coffre.mjs";
import { RENOMMES, reprendreAnciens } from "./renommes.mjs";
import { TYPES_DOCUMENT } from "./annonces.mjs";
import { FAMILLES, chiffresPrix, detailNombre, ecartBien, plat } from "./vitrine.mjs";
import { base, compter, creer, ecartees, compterEnvois, envoisDeLaRecherche, etatCorrespondances, lireEnvoi, lireUne, lister, marquerCorrespondances, noterEnvoi, noterRetour, reglerRappelEnvoi, remplacer, retirerEnvoi, supprimer } from "./recherches-d1.mjs";
import { annulerRelances, rattraper, synchroniser } from "./envois.mjs";
import { envoiMatchRoute, relevantDeLEnvoiMatch } from "./envoi-match.mjs";
import { oublierTraces } from "./alix-traces.mjs";
import { MAX_TEXTE, baseNotes, corbeille as corbeilleNote, creer as creerNote, detacher, ecrireFiche, nouvelId as nouvelIdNote } from "./notes-d1.mjs";

export const CLE_CLIENTS = "acces/clients.json";
const MAX_RECHERCHES = 500; // par courtier
const MAX_ENVOIS = 200; // par recherche
const TROP_D_ENVOIS = `${MAX_ENVOIS} envois au plus pour ce client : retirez-en.`;
const MAX_REFERENCE = 160;
const COURTIER_PAR_DEFAUT = "gregory-lyonnet"; // une recherche reprise sans courtier revient à Greg
const MAX_BIENS = 20; // ceux qu'Alix lit pour une recherche
// Match ne montre que les recherches en cours : un contact conclu ou suspendu ne cherche plus.
const CHERCHE_ENCORE = new Set(["active", "en-attente"]);
const MAX_PAIRES = 500; // par geste de Match
const MAX_PAR_RECHERCHE = 60, MAX_MATCH = 3000; // une recherche sans critère répondrait à tous les biens

const vide = () => ({ recherches: [], biens: {} });

const COFFRE = coffre(CLE_CLIENTS, "clients");

/** { recherches: [...], biens: { <slug>: {proprietaire, partage} } }, déchiffré. */
export async function lireClients(env) {
  const lu = await COFFRE.lire(env);
  if (!lu) return vide();
  // Un bien renommé retrouve son privé, rangé sous son ancien slug (gestion/renommes.mjs) ; réécrit sous le nouveau
  // au prochain enregistrement.
  return { recherches: Array.isArray(lu.recherches) ? lu.recherches : [], biens: reprendreAnciens(lu.biens && typeof lu.biens === "object" ? lu.biens : {}) };
}

export async function ecrireClients(env, valeur) {
  await COFFRE.ecrire(env, valeur);
}

/** Lit, change et réécrit le coffre sous condition (etag) : deux gestes au même instant ne s'effacent pas l'un
 *  l'autre. `changer(prive)` modifie en place et rend ce qu'il veut, ou lève pour tout arrêter sans rien écrire. */
export async function modifierClients(env, changer) {
  for (let essai = 0; essai < 5; essai++) {
    const { valeur, etag } = await COFFRE.lireAvecEtag(env);
    const lu = valeur || vide();
    const prive = { recherches: Array.isArray(lu.recherches) ? lu.recherches : [], biens: reprendreAnciens(lu.biens && typeof lu.biens === "object" ? lu.biens : {}) };
    const rendu = await changer(prive);
    if (await COFFRE.ecrireSi(env, prive, etag)) return rendu;
  }
  throw Object.assign(new Error("Le privé des biens change en ce moment. Réessayez dans un instant."), { statut: 409 });
}

// ─── Les pièces internes ────────────────────────────────────────

/** La clé R2 d'une pièce interne. */
export const clePiece = (slug, fichier) => `interne/${slug}/${fichier}`;

/** Les clés où chercher une pièce : sous le slug du bien, puis sous ses anciens slugs (gestion/renommes.mjs). */
export const clesPiece = (slug, fichier) =>
  [slug, ...Object.keys(RENOMMES).filter((ancien) => RENOMMES[ancien] === slug)].map((s) => clePiece(s, fichier));

/** Les pièces d'un bien telles que l'écran les montre : avec leur libellé (« PDF », « Photo », « Word »…). */
export const piecesVues = (b) => (b?.pieces || []).map((p) => ({ ...p, genre: TYPES_DOCUMENT[p.type]?.genre || "Document" }));

/** Le privé d'un bien effacé (Greg, 26.11.2026) : son propriétaire, son partage et sa commission s'en vont avec lui,
 *  et ses pièces internes (Greg, 10.12.2026) : leurs objets dans R2, puis l'entrée du coffre. */
export async function oublierProprietaire(env, slug) {
  const avant = (await lireClients(env)).biens;
  const pieces = avant[slug]?.pieces || [];
  const cles = new Set(pieces.flatMap((p) => clesPiece(slug, p.fichier)));
  // Une pièce déposée dont l'inscription a échoué n'est pas dans le coffre : la liste du dossier la retrouve.
  if (env.PHOTOS.list) {
    let curseur;
    do {
      const l = await env.PHOTOS.list({ prefix: clePiece(slug, ""), cursor: curseur });
      for (const o of l.objects) cles.add(o.key);
      curseur = l.truncated ? l.cursor : undefined;
    } while (curseur);
  }
  await Promise.all([...cles].map((c) => env.PHOTOS.delete(c)));
  if (!(slug in avant)) return;
  await modifierClients(env, (prive) => {
    delete prive.biens[slug];
  });
}

// ─── Validation ─────────────────────────────────────────────────

const texte = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const entier = (v) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Des coordonnées : nom, téléphone, e-mail (et adresse). Erreurs en français. */
function coordonnees(brut, { adresse = false, nomRequis = false } = {}) {
  const o = brut && typeof brut === "object" ? brut : {};
  const c = { nom: texte(o.nom, 120), telephone: texte(o.telephone, 40), email: texte(o.email, 120).toLowerCase() };
  if (adresse) c.adresse = String(o.adresse ?? "").split("\n").map((l) => texte(l, 200)).filter(Boolean).join("\n").slice(0, 400);
  // La note de Greg sur le propriétaire (Julien, 19.11.2026), gardée avec ses coordonnées.
  if (adresse) c.note = String(o.note ?? "").trim().slice(0, 2000);
  const erreurs = [];
  if (nomRequis && !c.nom) erreurs.push("Il faut le nom du client.");
  if (c.email && !EMAIL.test(c.email)) erreurs.push("L'adresse e-mail n'est pas valide.");
  if (c.telephone && !/^[+\d][\d\s().\/-]{3,}$/.test(c.telephone)) erreurs.push("Le numéro de téléphone n'est pas valide.");
  return { c, erreurs };
}

// Les types que Greg cherche (vocal du 22.11.2026), et la famille de biens de chacun pour la correspondance.
export const TYPES_RECHERCHE = {
  appartement: "appartement", villa: "maison", maison: "maison", chalet: "maison", terrain: "terrain",
  immeuble: "immeuble", hotel: "immeuble", bureau: "bureau",
};
export const DELAIS = ["immediat", "3-mois", "6-mois", "flexible"];
// La piscine (Greg, 09.12.2026) : déjà là, ou possible à construire. Sans choix, indifférent.
export const PISCINES = ["piscine", "piscinable"];
export const FINANCEMENTS = ["confirme", "a-confirmer"];
export const STATUTS = ["active", "en-attente", "suspendue", "conclue"];
const choix = (v, permis) => (permis.includes(plat(v).replace(/ /g, "-")) ? plat(v).replace(/ /g, "-") : null);
const ouiNon = (v) => (v === true || v === "oui" ? true : v === false || v === "non" ? false : null);
// Une date « 2027-06-01 » qui existe : ni 31 février, ni an 0000.
const date = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v ?? ""));
  if (!m || +m[1] < 1) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? String(v) : null;
};
const mots = (v, n, max) => [...new Set((Array.isArray(v) ? v : String(v || "").split(",")).map((x) => texte(x, max)).filter(Boolean))].slice(0, n);

export const CIVILITES = ["madame", "monsieur"];
/** Le client d'une recherche : ses coordonnées, s'il est en contact direct, sinon qui l'a envoyé. */
function clientDe(brut) {
  const o = brut && typeof brut === "object" ? brut : {};
  const { c, erreurs } = coordonnees(o, { nomRequis: true });
  c.prenom = texte(o.prenom, 80);
  c.direct = ouiNon(o.direct);
  c.apporteur = c.direct === true ? "" : texte(o.apporteur, 160);
  if (CIVILITES.includes(o.civilite)) c.civilite = o.civilite;
  if (date(o.accordWhatsapp)) c.accordWhatsapp = o.accordWhatsapp;
  return { c, erreurs };
}

/** Les critères d'une recherche, nettoyés. Les anciens champs (piscine, vue, mitoyen) passent dans les listes. */
export function criteresDe(brut, avant = null) {
  const o = brut && typeof brut === "object" ? brut : {};
  const erreurs = [];
  const indispensables = mots(o.indispensables, 12, 60);
  const redhibitoires = mots(o.redhibitoires, 12, 60);
  const ancienneVue = choix(o.vue, ["lac", "mer", "montagne", "degagee"]);
  if (o.piscine === true && !indispensables.some((x) => /piscine/.test(plat(x)))) indispensables.push("Piscine");
  if (ancienneVue && !indispensables.some((x) => /\bvue\b/.test(plat(x)))) indispensables.push(ancienneVue === "degagee" ? "Vue dégagée" : `Vue ${ancienneVue}`);
  if (o.mitoyen === false && !redhibitoires.some((x) => /mitoyen/.test(plat(x)))) redhibitoires.push("Maison mitoyenne");
  const renovation = ouiNon(o.renovation);
  const c = {
    transaction: ["vente", "location"].includes(o.transaction) ? o.transaction : null,
    types: [...new Set((Array.isArray(o.types) ? o.types : []).map(plat).filter((t) => TYPES_RECHERCHE[t]))],
    communes: mots(o.communes, 20, 80),
    quartiers: mots(o.quartiers, 20, 80),
    surface: entier(o.surface),
    terrain: entier(o.terrain),
    chambres: entier(o.chambres),
    // Le maximum, s'il y en a un (Greg, 21.12.2026 : « 5/6 ») ; `chambres` reste le minimum, ce qu'Alix lit.
    chambresMax: entier(o.chambresMax),
    sdb: entier(o.sdb),
    budgetMin: entier(o.budgetMin),
    budgetIdeal: entier(o.budgetIdeal),
    budgetMax: entier(o.budgetMax),
    devise: ["CHF", "EUR", "AED"].includes(o.devise) ? o.devise : "CHF",
    periode: o.transaction === "location" && ["mois", "semaine", "jour", "an"].includes(o.periode) ? o.periode : null,
    renovation,
    budgetHorsRenovation: renovation ? entier(o.budgetHorsRenovation) : null,
    budgetRenovation: renovation ? entier(o.budgetRenovation) : null,
    indispensables,
    redhibitoires,
    parking: entier(o.parking),
    garage: entier(o.garage),
    delai: choix(o.delai, DELAIS),
    // Flexible, avec une date limite au besoin (Greg, 09.12.2026 : « il doit acheter avant juin 2027 »).
    delaiAvant: null,
    piscineVoulue: choix(o.piscineVoulue, PISCINES),
    financement: choix(o.financement, FINANCEMENTS),
    offMarket: ouiNon(o.offMarket),
  };
  if (c.transaction === "location" && !c.periode) c.periode = "mois";
  if (c.delai === "flexible") {
    c.delaiAvant = date(o.delaiAvant);
    if (o.delaiAvant && !c.delaiAvant) erreurs.push("La date limite est invalide.");
    // Une date limite nouvelle ne peut pas être déjà passée ; celle qu'on garde telle quelle, si.
    else if (c.delaiAvant && c.delaiAvant !== avant?.delaiAvant && c.delaiAvant < aujourdhui()) erreurs.push("La date limite est déjà passée.");
  }
  if (c.budgetMin && c.budgetMax && c.budgetMin > c.budgetMax) erreurs.push("Le budget minimum dépasse le maximum.");
  if (c.budgetIdeal && c.budgetMax && c.budgetIdeal > c.budgetMax) erreurs.push("Le budget idéal dépasse le maximum.");
  for (const k of ["budgetMin", "budgetIdeal", "budgetMax", "budgetHorsRenovation", "budgetRenovation"]) if (c[k] && c[k] > 1e10) erreurs.push("Le budget est invalide.");
  if ((c.chambres && c.chambres > 50) || (c.chambresMax && c.chambresMax > 50)) erreurs.push("Le nombre de chambres est invalide.");
  else if (c.chambres && c.chambresMax && c.chambresMax < c.chambres) erreurs.push("Le maximum de chambres est sous le minimum.");
  if (c.surface && c.surface > 100000) erreurs.push("La surface est invalide.");
  if (c.sdb && c.sdb > 50) erreurs.push("Le nombre de salles de bains est invalide.");
  if (c.terrain && c.terrain > 10000000) erreurs.push("La surface du terrain est invalide.");
  if ((c.parking && c.parking > 50) || (c.garage && c.garage > 50)) erreurs.push("Le nombre de places est invalide.");
  // Ce que la correspondance lit (vitrine.mjs) : la piscine, la vue et le refus du mitoyen, tirés des listes.
  const indisp = indispensables.map(plat).join(" | ");
  // « Piscinable » n'écarte aucun bien : la possibilité d'en construire une ne se lit pas dans une annonce. Le choix
  // explicite gagne sur une « piscine » écrite dans les indispensables.
  c.piscine = c.piscineVoulue === "piscine" || (c.piscineVoulue !== "piscinable" && /piscine/.test(indisp)) ? true : null;
  c.vue = /\bvue (sur (le |la |les )?)?lac\b/.test(indisp) ? "lac" : /\bvue (sur (la )?)?mer\b/.test(indisp) ? "mer"
    : /\bvue (sur (la |les )?)?(montagne|alpes)/.test(indisp) ? "montagne" : /\bvue degagee\b/.test(indisp) ? "degagee" : null;
  c.mitoyen = redhibitoires.some((x) => /mitoyen/.test(plat(x))) ? false : o.mitoyen === true ? true : null;
  return { c, erreurs };
}

/** Le suivi d'une recherche : son statut, le dernier échange avec le client et la date de relance. */
function suiviDe(brut) {
  const o = brut && typeof brut === "object" ? brut : {};
  return { statut: choix(o.statut, STATUTS) || "active", dernierContact: date(o.dernierContact), relance: date(o.relance) };
}

/** Une recherche complète à partir de l'ancienne (ou rien) et des champs reçus. notes : le texte reçu, nettoyé, à
 *  écrire dans les notes (ecrireNotes), ou null sans champ notes ; la recherche garde les siennes (la copie).
 *  auteur : l'auteur d'une note écrite par Alix, « visiteur » si notes_de le dit, « alix » sinon (null hors Alix).
 *  avecAccord : l'accord du client reçu compte (accordOuvert) ; sinon celui de la fiche reste. */
export function recherche(avant, corps, session, avecAccord = false) {
  const erreurs = [];
  const r = avant ? structuredClone(avant) : { id: nouvelId(), courtier: session.courtier, cree: new Date().toISOString(), notes: "" };
  if (!avant || "client" in corps) {
    const recu = { ...(corps.client || {}) };
    // La civilité : null la retire ; une valeur inconnue, ou venue d'Alix, qui ne la voit pas, ne change rien.
    if ("civilite" in recu && (session.via === "alix" || (recu.civilite !== null && !CIVILITES.includes(recu.civilite)))) delete recu.civilite;
    // L'accord : true le pose au jour dit (celui déjà donné garde sa date), false ou null le retire ; rien d'autre ne le change.
    if (avecAccord && recu.accordWhatsapp === true) recu.accordWhatsapp = avant?.client?.accordWhatsapp || aujourdhui();
    else if (!avecAccord || (recu.accordWhatsapp !== false && recu.accordWhatsapp !== null)) delete recu.accordWhatsapp;
    const { c, erreurs: e } = clientDe({ ...(avant?.client || {}), ...recu });
    r.client = c;
    erreurs.push(...e);
  }
  if (!avant || "criteres" in corps) {
    const nouveaux = corps.criteres && typeof corps.criteres === "object" ? corps.criteres : {};
    const fusion = { ...(avant?.criteres || {}), ...nouveaux };
    // Un minimum changé seul (Alix ne connaît que `chambres`) au-dessus de l'ancien maximum : le maximum s'efface.
    if ("chambres" in nouveaux && !("chambresMax" in nouveaux) && fusion.chambresMax && Number(fusion.chambres) > fusion.chambresMax) fusion.chambresMax = null;
    const { c, erreurs: e } = criteresDe(fusion, avant?.criteres);
    r.criteres = c;
    erreurs.push(...e);
  }
  if (!avant || "suivi" in corps) r.suivi = suiviDe({ ...(avant?.suivi || {}), ...(corps.suivi || {}) });
  let notes = null;
  if ("notes" in corps) {
    notes = String(corps.notes ?? "").trim();
    // La limite des notes, comptée comme la base la compte : en caractères (gestion/notes.mjs).
    if ([...notes].length > MAX_TEXTE) erreurs.push("La note dépasse 100 000 caractères.");
  }
  r.modifie = new Date().toISOString();
  const auteur = session.via === "alix" ? (corps.notes_de === "visiteur" ? "visiteur" : "alix") : null;
  return { r, erreurs, notes, auteur };
}

// L'empreinte d'un texte (SHA-256, en hexadécimal) : la clé d'une note d'Alix rejouée.
async function empreinte(t) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return Array.from(new Uint8Array(h), (o) => o.toString(16).padStart(2, "0")).join("");
}

/** Le champ notes d'une recherche écrite, dans les notes (voir l'en-tête). r : la recherche telle que rangée. */
async function ecrireNotes(env, r, notes, session, auteur) {
  if (notes == null) return;
  const db = await baseNotes(env);
  if (session.via !== "alix") {
    await ecrireFiche(db, { recherche: r, texte: notes, par: session.courtier });
    return;
  }
  await notesDAlix(db, r, notes, auteur);
}

/**
 * Le champ notes qu'Alix écrit dans une recherche : aujourd'hui, une nouvelle note liée au client, à côté de la note de
 * la fiche. L'autre voie, décision encore ouverte de Julien (étape 2, décision 1) : un ajout d'Alix (ajouter() de
 * gestion/notes-d1.mjs) dans la note de la fiche, « f » + id de la recherche, sans toucher son texte ni sa copie. Tout
 * se décide ici, le reste de la recherche n'en dépend pas.
 */
async function notesDAlix(db, r, notes, auteur = "alix") {
  // Alix n'efface rien : un texte vide ne fait rien.
  if (!notes) return;
  await creerNote(db, {
    id: nouvelIdNote(), courtier: r.courtier, texte: notes, liens: [{ genre: "client", cible: r.id }], epinglee: false,
    origine: "whatsapp_texte", auteur, rappel: null, maintenant: new Date().toISOString(),
    // Rangée sous le compte, comme les clés de gestion/notes.mjs. La clé d'Alix reste celle d'avant ; celle d'un
    // visiteur porte sa provenance, pour que le même texte des deux provenances fasse deux notes.
    cle: `${r.courtier}:fiche-alix:${auteur === "visiteur" ? "visiteur:" : ""}${r.id}:${await empreinte(notes)}`,
  });
}

/** Une recherche rangée avant la base (R2), dans la forme d'aujourd'hui, pour la reprise. */
export function reprise(r) {
  const { c: client } = clientDe(r.client || {});
  const { c: criteres } = criteresDe(r.criteres || {});
  const maintenant = new Date().toISOString();
  // Une ligne incomplète ne doit pas bloquer la reprise de toutes les autres (relecture du 22.11.2026).
  return { id: /^r[0-9a-f]{10}$/.test(r.id || "") ? r.id : nouvelId(), courtier: texte(r.courtier, 80) || COURTIER_PAR_DEFAUT, cree: r.cree || maintenant, modifie: r.modifie || maintenant, client: { ...client, nom: client.nom || "Client" },
    criteres, suivi: suiviDe({}), notes: String(r.notes ?? "").slice(0, 2000) };
}

// La date du jour à Genève (AAAA-MM-JJ), pas en UTC : un envoi après minuit est du jour même.
const aujourdhui = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date());
// Le jour de relance reçu : une date après aujourd'hui, null (pas de rappel choisi : les quatre jours), ou false (refusé).
function rappelDe(corps) {
  if (corps.rappel == null || corps.rappel === "") return null;
  const d = date(corps.rappel);
  return d && d > aujourdhui() ? d : false;
}

const nouvelId = () => "r" + Array.from(crypto.getRandomValues(new Uint8Array(5)), (o) => o.toString(16).padStart(2, "0")).join("");

// ─── La correspondance ──────────────────────────────────────────

const quartier = (a) => (a.details || []).find((d) => d[0] === "Quartier")?.[1] || "";

/** Les biens (non masqués) qui répondent à une recherche, les plus proches d'abord. */
export function biensPour(donnees, criteres) {
  const zones = [...(criteres.communes || []), ...(criteres.quartiers || [])].map(plat).filter(Boolean);
  const types = [...new Set((criteres.types || []).map((t) => TYPES_RECHERCHE[t] || (FAMILLES[t] ? t : null)).filter(Boolean))];
  const regle = { ...criteres, communes: [], types };
  const trouves = [];
  for (const a of donnees.annonces || []) {
    if (zones.length) {
      const lieux = [a.localite, quartier(a)].map(plat).filter(Boolean);
      if (!zones.some((z) => lieux.some((l) => l === z || l.includes(z) || z.includes(l)))) continue;
    }
    // Pas une chambre de moins (Greg, 18.12.2026) : ecartBien en tolère une, pour la vitrine.
    const chambres = detailNombre(a, "Chambres");
    if (criteres.chambres && chambres != null && chambres < criteres.chambres) continue;
    // Ni une de plus que le maximum (Greg, 21.12.2026 : « 5/6 »).
    if (criteres.chambresMax && chambres != null && chambres > criteres.chambresMax) continue;
    const e = ecartBien(a, regle);
    if (e != null) trouves.push({ a, e });
  }
  return trouves.sort((x, y) => x.e - y.e).map((t) => t.a);
}

/** Ce qu'on montre d'un bien trouvé : de quoi le reconnaître et l'ouvrir. */
export function bienTrouve(a) {
  return {
    slug: a.slug, titre: a.titre, localite: a.localite, quartier: quartier(a) || null, categorie: a.categorie, transaction: a.transaction,
    prix: a.prix, ...chiffresPrix(a.prix), reference: a.reference || null, courtier: a.courtier,
    chambres: detailNombre(a, "Chambres"), surface: detailNombre(a, "Surface habitable"),
    enLigne: (a.photos || []).length > 0, offMarket: !!a.prive,
  };
}

const visible = (session, r) => session.role === "admin" || r.courtier === session.courtier;
// Les critères qui choisissent des biens (le reste se lit dans leurs listes).
// La vente ou la location seule ne choisit rien : « Modifier le contact » la pose d'office.
const CHOISISSENT = ["types", "communes", "quartiers", "surface", "terrain", "chambres", "chambresMax", "sdb", "budgetMin", "budgetIdeal", "budgetMax", "indispensables", "redhibitoires"];
const sansCritere = (c = {}) => CHOISISSENT.every((k) => c[k] == null || c[k] === "" || (Array.isArray(c[k]) && !c[k].length));
/** Un client entré dans les Envois sans recherche (origine « envois ») ne répond à aucun bien tant qu'il n'a aucun
 *  critère : ni dans Match, ni dans sa fiche, ni dans celle d'un bien. Les autres recherches, comme avant. */
export const repond = (r) => !(r.origine === "envois" && sansCritere(r.criteres));
const resume = (r) => ({ id: r.id, client: { nom: r.client?.nom || "" } });

/** La base des recherches (D1), prête ; les recherches encore dans R2 y passent une fois, puis R2 n'en garde plus.
 *  Celle des routes, et du bandeau « À traiter » du panneau d'Alix (gestion/alix-traiter.mjs). */
export function baseDesRecherches(env) {
  return base(env, async () => {
    const prive = await lireClients(env);
    if (!prive.recherches.length) return [];
    return prive.recherches.map(reprise);
  }, async () => {
    const prive = await lireClients(env);
    if (prive.recherches.length) await ecrireClients(env, { ...prive, recherches: [] });
  });
}

// Une recherche lue, avec ce que la correspondance tire de ses listes (piscine, vue, mitoyen).
const prete = (r) => ({ ...r, criteres: criteresDe(r.criteres).c });
// La même pour une session. Jusqu'à la mise en service du panneau, Alix ne voit pas la civilité (décision de Julien,
// 19.12.2026) : la condition est à retirer ce jour-là, avec l'essai civilite_cachee_a_alix.
// L'accord du client aux messages WhatsApp : seulement avec le module envoi-match, ouvert à ce compte ; jamais à Alix.
const accordOuvert = (session, config) => session.via !== "alix" && !!config?.modules.has("envoi-match");
function pretePour(session, r, config) {
  const p = prete(r);
  if (p.client?.accordWhatsapp && !accordOuvert(session, config)) { const { accordWhatsapp, ...client } = p.client; p.client = client; }
  if (session.via === "alix" && p.client?.civilite) { const { civilite, ...client } = p.client; p.client = client; }
  return p;
}

/** Les recherches visibles à la session, comme GET /clients : un courtier les siennes, un admin toutes. Sans `config`,
 *  l'accord du client n'y est pas. */
export async function recherchesVisibles(env, session, config) {
  return (await lister(await baseDesRecherches(env), session.role === "admin" ? null : session.courtier)).map((r) => pretePour(session, r, config));
}

// ─── Les routes ─────────────────────────────────────────────────

export function relevantDesClients(route) {
  return route === "/clients" || route.startsWith("/clients/") || /^\/annonces\/[a-z0-9-]+\/prive$/.test(route);
}

/** Une recherche nouvelle signalée au socle, après la réponse. Ne lève jamais : un socle non réglé ou en panne laisse
 *  une ligne au journal, et Alix la rattrape à son passage de 8 h ou 18 h. */
export async function signalerRecherche(env, id) {
  if (!socle(env)) return false;
  try {
    const r = await versSocle(env, "recherche", { recherche: id });
    if (r.ok) return true;
    console.error("recherche non signalée au socle", r.status);
  } catch (e) {
    console.error("recherche non signalée au socle", e.message);
  }
  return false;
}

export async function clientsRoute(request, env, route, config, session, github, attendre = () => {}) {
  try {
    return await routes(request, env, route, config, session, github, attendre);
  } catch (e) {
    if (e.statut) return json({ erreur: e.message }, e.statut);
    throw e;
  }
}

async function routes(request, env, route, config, session, github, attendre = () => {}) {
  const methode = request.method;
  const pret = (r) => pretePour(session, r, config);
  const avecAccord = accordOuvert(session, config);
  // Les notes d'un contact et les recherches d'un bien : seulement si leur module est allumé (gestion/modules.mjs,
  // décisions 11b.6 et T4).
  const avecNotes = config.modules.has("notes");
  const avecContacts = config.modules.has("contacts");
  const donneesSite = async () => JSON.parse((await lire(config, github)).textes[CHEMIN_DONNEES]);

  const db = () => baseDesRecherches(env);
  const lesMiennes = () => recherchesVisibles(env, session, config);
  // Les biens d'une recherche, sans ceux que Greg a écartés pour elle dans Match (Greg, 21.12.2026). `ecartes` : déjà lus.
  // `tousLesBiens` pour la page du client (revue du 23.12.2026 : elle s'arrêtait à vingt) ; `biens`, les vingt premiers,
  // pour Alix, qui annonce à Greg ce qui s'y ajoute (packs/immobilier/recherches.py) : l'allonger lui ferait tout annoncer.
  const avecBiens = async (r, donnees, ecartes) => {
    const e = ecartes || await ecartees(await db(), [r.id]);
    const tous = repond(r) ? biensPour(donnees, r.criteres).filter((a) => !e.has(r.id + " " + a.slug)).map((a) => a.slug) : [];
    return { ...r, biens: tous.slice(0, MAX_BIENS), tousLesBiens: tous };
  };
  // Les envois (module envois) : leurs relances suivent chaque écriture (gestion/envois.mjs). Sans le module, un
  // rappel reçu est ignoré, et une relance déjà posée peut seulement partir.
  const avecEnvois = config.modules.has("envois");
  const connus = (donnees) => new Map([...donnees.annonces, ...(donnees.masquees || [])].map((a) => [a.slug, a]));
  const relancer = (base, id, donnees) => synchroniser(env, config, base, id, { titreDe: (s) => connus(donnees).get(s)?.titre || "", attendre });
  // Le bien d'un envoi : un bien de la gestion (slug, une chaîne), ou une référence tapée (160 signes).
  const bienEnvoye = (corps, donnees) => {
    if (corps.slug != null && corps.slug !== "" && typeof corps.slug !== "string") return { erreur: "Le bien est illisible." };
    const slug = corps.slug || "", reference = texte(corps.reference, MAX_REFERENCE);
    if (slug && !connus(donnees).has(slug)) return { erreur: "Ce bien n’est pas dans la gestion." };
    if (!reference && !slug) return { erreur: "Il faut le bien envoyé." };
    return { slug, reference };
  };
  const corpsJson = async () => {
    const corps = await request.json().catch(() => null);
    if (!corps || typeof corps !== "object") throw Object.assign(new Error("Requête illisible."), { statut: 400 });
    return corps;
  };

  if (route === "/clients" && methode === "GET") {
    const [prive, donnees, recherches] = await Promise.all([lireClients(env), donneesSite(), lesMiennes()]);
    const miens = new Set([...donnees.annonces, ...(donnees.masquees || [])].filter((a) => peutModifier(session, a)).map((a) => a.slug));
    const ecartes = await ecartees(await db(), recherches.map((r) => r.id));
    // Une relance perdue (une panne, le module allumé après coup) se rattrape ici, après la réponse.
    if (avecEnvois) attendre(db().then((base) => rattraper(env, config, base, session.role === "admin" ? null : session.courtier,
      { titreDe: (s) => connus(donnees).get(s)?.titre || "", attendre })));
    return json({
      recherches: await Promise.all(recherches.map((r) => avecBiens(r, donnees, ecartes))),
      // Sans les pièces internes : elles se lisent par le bien (…/prive), et Alix ne les voit pas.
      biens: Object.fromEntries(Object.entries(prive.biens).filter(([slug]) => miens.has(slug)).map(([slug, { pieces, ...b }]) => [slug, b])),
    });
  }

  if (route === "/clients/recherches" && methode === "POST") {
    const corps = await corpsJson();
    const { r, erreurs, notes, auteur } = recherche(null, corps, session, avecAccord);
    if (erreurs.length) return json({ erreur: erreurs.join(" ") }, 400);
    const base = await db();
    if (await compter(base, session.courtier) >= MAX_RECHERCHES) return json({ erreur: `${MAX_RECHERCHES} recherches au plus : supprimez-en.` }, 400);
    await creer(base, r);
    if (avecNotes) await ecrireNotes(env, r, notes, session, auteur);
    // Une recherche saisie dans la gestion : Alix l'annonce à son courtier (socle, /site/<client>/recherche). Celles
    // d'Alix (WhatsApp, panneau) ne se signalent pas : elle les connaît déjà.
    if (session.via !== "alix") attendre(signalerRecherche(env, r.id));
    return json({ recherche: await avecBiens(pret(await lireUne(base, r.id)), await donneesSite()) }, 201);
  }

  // Un bien envoyé au client depuis Match (module envoi-match) : gestion/envoi-match.mjs.
  if (relevantDeLEnvoiMatch(route)) {
    const base = await db();
    const lire = async (id) => { const r = await lireUne(base, id); return r && visible(session, r) ? r : null; };
    return envoiMatchRoute(request, env, route, session, {
      config, base, lire, donnees: donneesSite, attendre, relancer: (id, donnees) => relancer(base, id, donnees),
      rendre: async (id, donnees) => { const r = await lire(id); return r && avecBiens(pret(r), donnees); },
      plein: async (id) => ((await compterEnvois(base, id)) >= MAX_ENVOIS ? TROP_D_ENVOIS : null),
    });
  }

  // Match : les paires des recherches en cours, sur tous les biens qui leur répondent (pas seulement les vingt premiers).
  if (route === "/clients/correspondances" && methode === "GET") {
    const [donnees, recherches] = await Promise.all([donneesSite(), lesMiennes()]);
    const paires = recherches.filter((r) => CHERCHE_ENCORE.has(r.suivi?.statut || "active") && repond(r))
      .flatMap((r) => biensPour(donnees, r.criteres).slice(0, MAX_PAR_RECHERCHE).map((a) => [r.id, a.slug])).slice(0, MAX_MATCH);
    const etats = await etatCorrespondances(await db(), paires);
    return json({ correspondances: etats.sort((a, b) => b.apparue.localeCompare(a.apparue)) });
  }
  if (route === "/clients/correspondances" && methode === "PUT") {
    // Match est un geste de Greg dans la gestion : Alix ne marque ni n'écarte.
    if (session.via === "alix") return json({ erreur: "Réservé à la gestion." }, 403);
    const corps = await corpsJson();
    const valide = (p) => Array.isArray(p) && p.length === 2 && typeof p[0] === "string" && typeof p[1] === "string"
      && /^r[0-9a-f]{10}$/.test(p[0]) && /^[a-z0-9-]{1,120}$/.test(p[1]);
    const paires = Array.isArray(corps.paires) && corps.paires.every(valide) ? corps.paires : [];
    if (!paires.length) return json({ erreur: "Aucune correspondance donnée." }, 400);
    if (paires.length > MAX_PAIRES) return json({ erreur: `${MAX_PAIRES} correspondances au plus à la fois.` }, 400);
    if (corps.vue !== true && typeof corps.ecartee !== "boolean") return json({ erreur: "Vue ou écartée ?" }, 400);
    // Seulement les recherches de ce courtier (toutes pour un admin).
    const miennes = new Set((await lesMiennes()).map((r) => r.id));
    const permises = paires.filter(([r]) => miennes.has(r));
    if (permises.length < paires.length) return json({ erreur: "Recherche introuvable." }, 404);
    const changees = await marquerCorrespondances(await db(), permises, { vue: corps.vue === true, ecartee: corps.ecartee });
    return json({ changees });
  }

  // Un envoi saisi à la main dans la vue Envois (module envois) : à un client connu, ou à un nouveau nom, qui devient
  // une recherche sans critère, sans annonce à Alix (elle n'est pas une recherche de biens).
  if (route === "/clients/envois" && methode === "POST") {
    if (session.via === "alix") return json({ erreur: "Réservé à la gestion." }, 403);
    const corps = await corpsJson();
    const donnees = await donneesSite();
    const { slug, reference, erreur } = bienEnvoye(corps, donnees);
    if (erreur) return json({ erreur }, 400);
    const rappel = rappelDe(corps);
    if (rappel === false) return json({ erreur: "Le rappel doit tomber après aujourd’hui." }, 400);
    const envoye = date(corps.date) || aujourdhui();
    if (envoye > aujourdhui()) return json({ erreur: "L’envoi ne peut pas être dans le futur." }, 400);
    const base = await db();
    let r;
    if (typeof corps.recherche === "string" && corps.recherche) {
      r = await lireUne(base, corps.recherche);
      if (!r || !visible(session, r)) return json({ erreur: "Client introuvable." }, 404);
      if (await compterEnvois(base, r.id) >= MAX_ENVOIS) return json({ erreur: TROP_D_ENVOIS }, 400);
    } else {
      const c = corps.client && typeof corps.client === "object" ? corps.client : {};
      const { r: neuve, erreurs } = recherche(null, { client: { prenom: c.prenom, nom: c.nom } }, session);
      if (erreurs.length) return json({ erreur: erreurs.join(" ") }, 400);
      if (await compter(base, session.courtier) >= MAX_RECHERCHES) return json({ erreur: `${MAX_RECHERCHES} recherches au plus : supprimez-en.` }, 400);
      await creer(base, { ...neuve, origine: "envois" });
      r = await lireUne(base, neuve.id);
    }
    const n = await noterEnvoi(base, r.id, { reference, slug, envoye, retour: "", origine: "gestion", rappel });
    await relancer(base, r.id, donnees);
    return json({ recherche: await avecBiens(pret(await lireUne(base, r.id)), donnees), envoi: n }, 201);
  }

  const parId = /^\/clients\/recherches\/(r[0-9a-f]{10})(\/biens|\/envois(?:\/(\d{1,9}))?)?$/.exec(route);
  if (parId) {
    const [, id, suite, envoi] = parId;
    const base = await db();
    const lue = await lireUne(base, id);
    if (!lue || !visible(session, lue)) return json({ erreur: "Recherche introuvable." }, 404);
    const avant = pret(lue);
    if (suite === "/biens" && methode === "GET") {
      const e = await ecartees(base, [id]);
      const trouves = repond(avant) ? biensPour(await donneesSite(), avant.criteres).filter((a) => !e.has(id + " " + a.slug)) : [];
      return json({ recherche: avant, total: trouves.length, biens: trouves.slice(0, MAX_BIENS).map(bienTrouve) });
    }
    // Un bien envoyé au client (Alix le note quand Greg l'envoie), puis le retour du client sur ce bien.
    if (suite === "/envois" && methode === "POST") {
      const corps = await corpsJson();
      const donnees = await donneesSite();
      const { slug, reference, erreur } = bienEnvoye(corps, donnees);
      if (erreur) return json({ erreur }, 400);
      const envoye = date(corps.date) || aujourdhui();
      if (envoye > aujourdhui()) return json({ erreur: "L’envoi ne peut pas être dans le futur." }, 400);
      const rappel = avecEnvois ? rappelDe(corps) : null;
      if (rappel === false) return json({ erreur: "Le rappel doit tomber après aujourd’hui." }, 400);
      if (await compterEnvois(base, id) >= MAX_ENVOIS) return json({ erreur: TROP_D_ENVOIS }, 400);
      // Alix : toujours « alix » ; la gestion : « match » (Valider), ou l'origine d'un envoi remis après « Annuler ».
      const origine = session.via === "alix" ? "alix" : ["match", "alix"].includes(corps.origine) ? corps.origine : "gestion";
      const retour = String(corps.retour ?? "").trim().slice(0, 1000);
      const repondu = date(corps.repondu) || (corps.repondu === true || retour ? aujourdhui() : null);
      const n = await noterEnvoi(base, id, { reference, slug, envoye, retour, origine, rappel, repondu });
      await relancer(base, id, donnees);
      return json({ recherche: await avecBiens(pret(await lireUne(base, id)), donnees), envoi: n }, 201);
    }
    if (suite?.startsWith("/envois/") && methode === "DELETE") {
      if (session.via === "alix") return json({ erreur: "Réservé à la gestion." }, 403);
      const ancien = await lireEnvoi(base, id, Number(envoi));
      if (!ancien || !(await retirerEnvoi(base, id, Number(envoi)))) return json({ erreur: "Envoi introuvable." }, 404);
      const donnees = await donneesSite();
      await annulerRelances(env, config, lue.courtier, [ancien], attendre);
      // Un envoi plus ancien du même bien peut reprendre la relance.
      await relancer(base, id, donnees);
      return json({ recherche: await avecBiens(pret(await lireUne(base, id)), donnees) });
    }
    if (suite?.startsWith("/envois/") && methode === "PUT") {
      const corps = await corpsJson();
      const changeRappel = avecEnvois && "rappel" in corps;
      if (!("retour" in corps) && !("repondu" in corps) && !changeRappel) return json({ erreur: "Requête illisible." }, 400);
      const rappel = changeRappel ? rappelDe(corps) : null;
      if (rappel === false) return json({ erreur: "Le rappel doit tomber après aujourd’hui." }, 400);
      const e = await lireEnvoi(base, id, Number(envoi));
      if (!e) return json({ erreur: "Envoi introuvable." }, 404);
      if ("retour" in corps || "repondu" in corps) {
        const retour = "retour" in corps ? String(corps.retour ?? "").trim().slice(0, 1000) : e.retour;
        const repondu = !("repondu" in corps) ? undefined : corps.repondu === true ? aujourdhui() : date(corps.repondu) || null;
        await noterRetour(base, id, Number(envoi), retour, repondu);
      }
      if (changeRappel) await reglerRappelEnvoi(base, id, Number(envoi), rappel);
      const donnees = await donneesSite();
      await relancer(base, id, donnees);
      return json({ recherche: await avecBiens(pret(await lireUne(base, id)), donnees) });
    }
    if (!suite && methode === "PUT") {
      // Depuis la recherche lue, sans les champs que la correspondance en déduit : sinon une piscine, une vue ou un
      // « pas mitoyen » retirés des listes y reviendraient (relecture du 22.11.2026).
      const { r, erreurs, notes, auteur } = recherche(lue, await corpsJson(), session, avecAccord);
      if (erreurs.length) return json({ erreur: erreurs.join(" ") }, 400);
      await remplacer(base, r);
      if (avecNotes) await ecrireNotes(env, r, notes, session, auteur);
      const donnees = await donneesSite();
      // Conclu ou suspendu : ses relances partent ; de nouveau actif : elles reviennent, si leur heure est à venir.
      if ((lue.suivi?.statut || "active") !== (r.suivi?.statut || "active")) await relancer(base, id, donnees);
      return json({ recherche: await avecBiens(pret(await lireUne(base, id)), donnees) });
    }
    if (!suite && methode === "DELETE") {
      // Les relances de ses envois s'arrêtent avec elle : Alix ne relance pas un client effacé.
      const envois = await envoisDeLaRecherche(base, id);
      await supprimer(base, id);
      await annulerRelances(env, config, avant.courtier, envois, attendre);
      // Les notes qui la nomment gardent le lien, détaché sous le nom du client (gestion/notes-d1.mjs). Sans le module
      // notes, rien : sa base ne se crée pas (décision 11b.6).
      if (avecNotes) await detacher(env, "client", id, `${avant.client?.prenom || ""} ${avant.client?.nom || ""}`.trim(), avant.courtier)
        .catch((e) => console.error("notes détachées", id, e.message));
      // La note de sa fiche part avec elle, à la corbeille (30 jours) : l'ancien champ partait avec la recherche, et
      // une note épinglée sans client ne dirait plus de qui elle parle.
      if (avecNotes) await baseNotes(env).then((dbn) => corbeilleNote(dbn, "f" + id, avant.courtier, true, new Date().toISOString()))
        .catch((e) => console.error("note de la fiche à la corbeille", id, e.message));
      // Son Suivi (gestion/alix-traces.mjs) aussi ; module éteint, sa table ne se crée pas.
      if (config.modules.has("alix-panneau")) await oublierTraces(env, id).catch((e) => console.error("traces effacées", id, e.message));
      return json({ supprimee: id, client: avant.client?.nom || "" });
    }
    return json({ erreur: "Introuvable." }, 404);
  }

  const duBien = /^\/annonces\/([a-z0-9-]+)\/prive$/.exec(route);
  if (duBien) {
    const slug = duBien[1];
    const donnees = await donneesSite();
    const annonce = [...donnees.annonces, ...(donnees.masquees || [])].find((a) => a.slug === slug);
    if (!annonce) return json({ erreur: "Annonce introuvable." }, 404);
    if (!peutModifier(session, annonce)) return json({ erreur: "Cette annonce n'est pas la vôtre." }, 403);
    // Le privé des biens vit dans R2 : sans la base des recherches, il se lit et s'écrit quand même, sans les recherches.
    // Sans la base, les recherches restent dans R2 : on les réécrit telles quelles, jamais vidées (relecture du 22.11.2026).
    let avecBase = avecContacts;
    const [prive, toutes] = await Promise.all([lireClients(env), (avecContacts ? lesMiennes() : Promise.resolve([])).catch((e) => { if (e.statut === 503) { avecBase = false; return []; } throw e; })]);
    // Celles qui veulent ce bien, sans celles pour qui Greg l'a écarté dans Match.
    const voulu = toutes.filter((r) => repond(r) && biensPour({ annonces: [annonce] }, r.criteres).length);
    const ecartes = avecBase && voulu.length ? await ecartees(await db(), voulu.map((r) => r.id)) : new Set();
    const recherches = () => voulu.filter((r) => !ecartes.has(r.id + " " + slug)).map(resume);

    // Les pièces internes, pour la gestion seulement : Alix ne les voit pas.
    const avecPieces = (b) => (session.via === "alix" ? {} : { pieces: piecesVues(b) });
    if (methode === "GET") {
      const b = prive.biens[slug] || {};
      return json({ slug, proprietaire: b.proprietaire || null, partage: b.partage || { mode: "direct" }, commission: b.commission ?? null, recherches: recherches(), ...avecPieces(b) });
    }
    if (methode === "PUT") {
      const corps = await request.json().catch(() => null);
      if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);
      const b = { ...(prive.biens[slug] || {}) };
      const erreurs = [];
      if ("proprietaire" in corps) {
        const { c, erreurs: e } = coordonnees({ ...(b.proprietaire || {}), ...(corps.proprietaire || {}) }, { adresse: true });
        erreurs.push(...e);
        b.proprietaire = c;
      }
      if ("partage" in corps) {
        const p = corps.partage && typeof corps.partage === "object" ? corps.partage : {};
        if (!["direct", "partage"].includes(p.mode)) erreurs.push("Il faut dire si le bien est en direct ou partagé.");
        b.partage = p.mode === "partage"
          ? { mode: "partage", agence: texte(p.agence, 120), agent: texte(p.agent, 120), contact: texte(p.contact, 160) }
          : { mode: "direct" };
        if (p.mode === "partage" && !b.partage.agence && !b.partage.agent) erreurs.push("Il faut l'agence ou l'agent avec qui le bien est partagé.");
      }
      // La commission reçue sur le bien, en pour cent (Greg, 22.11.2026) : vide quand on ne s'en souvient pas.
      if ("commission" in corps) {
        const t = String(corps.commission ?? "").replace(",", ".").replace(/[%\s]/g, "");
        const n = Number(t);
        if (!t) delete b.commission;
        else if (!/^\d{1,3}(\.\d{1,2})?$/.test(t) || !(n > 0) || n > 100) erreurs.push("La commission est un pourcentage entre 0 et 100, par exemple 3 ou 2,5.");
        else b.commission = n;
      }
      if (erreurs.length) return json({ erreur: erreurs.join(" ") }, 400);
      b.modifie = new Date().toISOString();
      // Écrit sous condition, sur le coffre relu : une pièce interne déposée au même instant n'est pas perdue. Seuls les
      // champs reçus remplacent ceux du coffre relu.
      const ecrit = await modifierClients(env, (relu) => {
        const neuf = { ...(relu.biens[slug] || {}), modifie: b.modifie };
        for (const k of ["proprietaire", "partage", "commission"]) {
          if (!(k in corps)) continue;
          if (k in b) neuf[k] = b[k];
          else delete neuf[k];
        }
        relu.biens[slug] = neuf;
        // Les recherches sont dans la base (D1) : R2 ne garde que le privé des biens. Sans la base, elles y restent.
        if (avecBase) relu.recherches = [];
        return neuf;
      });
      return json({ slug, proprietaire: ecrit.proprietaire || null, partage: ecrit.partage || { mode: "direct" }, commission: ecrit.commission ?? null, recherches: recherches(), ...avecPieces(ecrit) });
    }
  }
  return json({ erreur: "Introuvable." }, 404);
}
