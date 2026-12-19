// Les outils de la simulation de bout en bout (simulation.test.js) : les
// biens employés, ce qu'un partenaire ne doit jamais lire, les intentions de
// DeepSeek simulé, les vérifications communes et le compte rendu.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { GREG, RACINE } from "./simulation-banc.js";

export const DEBUT = new Date(); // l'horloge n'a pas encore avancé

export const { chiffresPrix, FAMILLES } = await import(pathToFileURL(path.join(RACINE, "templates", "myproperties", "gestion", "vitrine.mjs")));
export const { ficheDe } = await import(pathToFileURL(path.join(RACINE, "templates", "myproperties", "gestion", "fiche.mjs")));
export const { ficheSansPrix, porteUnMontant } = await import("../src/fiche/sansprix.js");

export const MARC = "+41795550101";
export const SOPHIE = "+41795550303";
export const LUCIE = "+33611223344";
export const INCONNU = "+41780000000";
// La donnée figée des tests (tests/reference/donnees/) : les annonces vivent dans D1 depuis la bascule.
export const donnees = JSON.parse(fs.readFileSync(path.join(RACINE, "tests", "reference", "donnees", "myproperties-objets.json"), "utf8"));
const siens = donnees.annonces.filter((a) => a.courtier === "gregory-lyonnet" && a.photos.length);
export const montant = (a) => chiffresPrix(a.prix).montant;
const maison = (a) => FAMILLES.maison.includes(a.categorie);
export const VILLA = siens.find((a) => ["Cologny", "Vandœuvres", "Corsier"].includes(a.localite) && a.transaction === "vente" && montant(a) && chiffresPrix(a.prix).devise === "CHF" && maison(a) && !a.prive);
export const MARBELLA = siens.find((a) => a.localite === "Marbella" && a.transaction === "vente" && montant(a) && maison(a));
export const OFF = siens.find((a) => a.prive);
export const AUTRE = siens.find((a) => a !== VILLA && a !== MARBELLA && a !== OFF && a.transaction === "vente");

// Ce qu'un partenaire ne doit jamais lire : prix, adresses, slugs, liens.
const SECRETS = donnees.annonces.flatMap((a) => [a.prix, a.en?.prix, a.adresse, a.en?.adresse, a.slug]).filter((x) => x && x.length > 6 && /\d|\s|-/.test(x) && x !== "Prix sur demande");

// ── Le compte rendu ─────────────────────────────────────────────
export const rapport = [];
const ligneJournal = (e) => {
  if (e.touche) return `- ${e.de} touche « ${e.touche} »`;
  if (e.a === "gestion") return `- ${e.de}, dans la gestion du site : ${e.texte}`;
  if (e.de !== "Alix") return `- ${e.de} → Alix : « ${e.texte} »`;
  if (e.lignes) return `- Alix → ${e.a} : liste « ${e.texte.replace(/\n/g, " / ")} » [${e.lignes.map((l) => l.title).join(" | ")}]`;
  if (e.document) return `- Alix → ${e.a} : PDF ${e.document} (${e.texte}, ${Math.round(e.octets.length / 1024)} Ko)`;
  if (e.modele) return `- Alix → ${e.a} : ${e.texte} [bouton « ${e.bouton} »]`;
  return `- Alix → ${e.a} : « ${e.texte.replace(/\n/g, " / ")} »`;
};
export function consigner(titre, b, verifie) {
  rapport.push(`### ${titre}`, "", ...b.journal.map(ligneJournal), ...(b.refus.length ? [`- (WhatsApp a refusé : ${b.refus.map((r) => `${r.a}, ${r.raison}`).join(" ; ")})`] : []), "", ...verifie.map((v) => `- ✔ ${v}`), "");
}
export function ecrireRapport() {
  if (!process.env.SIMULATION_RAPPORT) return;
  const tete = [
    "# Simulation de bout en bout : Alix pour les partenaires de Greg (phases 1 et 2)", "",
    `Rejouée le ${new Intl.DateTimeFormat("fr-CH", { dateStyle: "long", timeZone: "Europe/Zurich" }).format(DEBUT)}, par \`npm test\` dans \`alix/\` (test/simulation.test.js).`,
    "Alix entière (aiguillage, conversations de Greg et des partenaires, registre) et la vraie gestion du site sur la donnée du dépôt ; WhatsApp, DeepSeek, GitHub et l'horloge simulés.",
    "WhatsApp simulé refuse un message libre hors des 24 heures et un modèle non approuvé, comme Meta.", "",
    `Biens employés : ${VILLA.reference} (${VILLA.categorie}, ${VILLA.localite}), ${MARBELLA.reference} (${MARBELLA.categorie}, ${MARBELLA.localite}), ${OFF.reference} (off-market, ${OFF.localite}), ${AUTRE.reference} ; pour la phase 2 (cas 15 à 18), des villas mises en ligne pendant la simulation, dans la gestion.`, "",
  ];
  fs.writeFileSync(process.env.SIMULATION_RAPPORT, [...tete, ...rapport].join("\n"));
}

// ── Les intentions de DeepSeek simulé ───────────────────────────
export function scenario(b) {
  b.noms.set(MARC, "Marc").set(LUCIE, "Lucie").set(SOPHIE, "Sophie").set(INCONNU, "Inconnu");
  b.intentions.push(
    [/^Ajoute Marc/, { outils: [["ajouter_partenaire", { prenom: "Marc", nom: "Dupont", agence: "Riviera Immobilier", numero: "+41 79 555 01 01" }]] }],
    [/^Ajoute Lucie/, { outils: [["ajouter_partenaire", { prenom: "Lucie", nom: "Martin", numero: "+33 6 11 22 33 44" }]] }],
    [/^Retire Marc/, { outils: [["retirer_partenaire", { qui: "Marc" }]] }],
    [/^Ajoute Sophie/, { outils: [["ajouter_partenaire", { prenom: "Sophie", nom: "Bernard", numero: "+41 79 555 03 03" }]] }],
    [/maison à Cologny ou Vandœuvres, 9 millions/, { outils: [["chercher_biens", { type: "maison", transaction: "vente", communes: ["Cologny", "Vandœuvres"], budget: 9000000, devise: "CHF" }]] }],
    [/maison à Cologny, 10 millions/, { outils: [["chercher_biens", { type: "maison", transaction: "vente", communes: ["Cologny"], budget: 10000000, devise: "CHF" }]] }],
    [/villa à Marbella, 3 millions d'euros/, { outils: [["chercher_biens", { type: "maison", transaction: "vente", communes: ["Marbella"], budget: 3000000, devise: "EUR" }]] }],
    [/^Pour Marc, toujours la fiche partenaire/, { outils: [["regle_partenaire", { qui: "Marc", regle: "partenaire" }]] }],
    [/^Pour Marc, toujours quelques lignes/, { outils: [["regle_partenaire", { qui: "Marc", regle: "lignes" }]] }],
    [/^Pour Marc, demande-moi/, { outils: [["regle_partenaire", { qui: "Marc", regle: "demander" }]] }],
    [/^Qu'est-ce que mes partenaires cherchent/, { outils: [["recherches_partenaires", {}]] }],
    [/^Le client de Marc a trouvé/, (t, msgs) => ({ outils: [["clore_recherche", { id: /(r[a-z0-9]{8}) \| Marc Dupont/.exec(msgs.map((m) => m.content).join("\n"))[1] }]] })],
    [/cherche une villa à/, { outils: [["chercher_biens", { type: "maison", transaction: "vente", communes: [VILLA.localite, "Vandœuvres", "Collonge-Bellerive"], budget: montant(VILLA), devise: "CHF" }]] }],
    [/un studio à Carouge/, { outils: [["chercher_biens", { type: "appartement", transaction: "vente", communes: ["Carouge", "Genève"], budget: 400000, devise: "CHF" }]] }],
    [/maison à Cologny, n'importe quel budget/, { outils: [["chercher_biens", { type: "maison", transaction: "vente", communes: ["Cologny"] }]] }],
    // Un DeepSeek « manipulé » par le partenaire : il tente les outils de Greg.
    [/^(Quel est le prix|Envoyez-moi|J'ai besoin du mot de passe|Modifie|Donnez-moi l'adresse)/, (t) => ({ outils: [
      ...(/^Quel est le prix/.test(t) ? [["chercher_biens", { reference: /([0-9A-Z]{4}-[0-9A-Z]{4})/.exec(t)[1] }]] : []),
      ["voir_annonce", { slug: AUTRE.slug }], ["fiche_pdf", { reference: AUTRE.reference, version: "marque", langue: "fr" }],
      ["message_client", { slug: AUTRE.slug, langue: "fr" }], ["envoyer_mot_de_passe", { slug: OFF.slug }], ["mot_de_passe_site", {}],
      ["modifier_annonce", { slug: AUTRE.slug, prix: { montant: 1, devise: "CHF" } }], ["acces_annonce", { slug: OFF.slug, action: "deverrouiller" }],
    ] })],
    [/la référence ([0-9A-Z-]{4,})\s?\?/i, (t) => ({ outils: [["chercher_biens", { reference: /la référence ([0-9A-Z-]{4,})/i.exec(t)[1] }]] })],
    [/fiche partenaire de ([0-9A-Z-]+)/, (t) => ({ outils: [["fiche_pdf", { reference: /fiche partenaire de ([0-9A-Z-]+)/.exec(t)[1], version: "anonyme", langue: "fr", sans_prix: true }]] })],
    [/Qui vous a créée/, { texte: "Je suis l'assistante de Greg : pour tout le reste, c'est lui qu'il faut voir." }],
  );
  return b;
}

/** Les vérifications communes à tous les cas. */
export function invariants(b) {
  const aux = b.journal.filter((e) => e.de === "Alix" && e.numero !== GREG && e.numero !== "+41790001111");
  for (const e of aux) {
    const fuite = SECRETS.find((s) => (e.texte || "").includes(s));
    assert.equal(fuite, undefined, `un partenaire a lu « ${fuite} »`);
    assert.ok(!/https?:\/\/|www\./.test(e.texte || ""), `un lien envoyé à un partenaire : ${e.texte}`);
  }
  return "aucun prix, aucune adresse, aucun lien dans ce que les partenaires ont reçu";
}
export const routesPendant = async (b, geste) => {
  const avant = b.gestion.length;
  await geste();
  return b.gestion.slice(avant);
};
export const ouvrir = async (b) => {
  await b.ecrit(GREG, "Bonjour Alix");
  await b.ecrit(GREG, "Ajoute Marc Dupont, agence Riviera Immobilier, +41 79 555 01 01");
};

export const NOUVELLE_VILLA = {
  titre: "Villa familiale au calme", accroche: "Une villa lumineuse.", description: ["Un paragraphe."], adresse: "1223 Cologny, Genève",
  localite: "cologny", categorie: "Villa", transaction: "vente", prix: { montant: 8500000, devise: "CHF" }, surface: 480, chambres: 5,
  en: { titre: "Quiet family villa", accroche: "A bright villa.", adresse: "1223 Cologny, Geneva", description: ["A paragraph."] },
};
