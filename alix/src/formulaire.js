// Le formulaire « Nouvelle annonce » (un WhatsApp Flow, Julien, 12.11.2026) :
// au lieu de dicter, Greg remplit dans WhatsApp une liste déroulante des
// communes du site (plus de « Colonier » pour Cologny), le type, vente ou
// location, le prix, l'adresse, les surfaces, et quelques mots sur le bien.
// À l'envoi, Alix reçoit les champs (webhook « nfm_reply ») et prépare le
// brouillon comme pour une annonce dictée ; la création reste à son oui.
//
// Le Flow est un formulaire simple, sans serveur de données : fabriqué ici
// d'après les communes et les types du site, publié chez Meta par
// scripts/alix-flow-annonce.mjs, son identifiant dans FLOW_ANNONCE.
import { CATEGORIES } from "./brouillon.js";
import { court } from "./gestion.js";
import { envoyerFlow } from "./meta.js";
import { sansArtefacts } from "./typographie.js";

export const VERSION_FLOW = "7.3";
export const ECRAN = "ANNONCE";
const AUTRE = "autre";
const NOMBRES = [["surface", "Surface habitable", "m²"], ["terrain", "Terrain (m²)", "m²"], ["pieces", "Pièces", ""], ["chambres", "Chambres", ""], ["sdb", "Salles de bains", ""], ["parkings", "Places de parc", ""]];
const identifiant = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Le Flow « Nouvelle annonce » (Flow JSON) d'après le choix du site : {communes: [{slug, nom}], categories, devises, periodes}. */
export function flowAnnonce({ communes, categories, devises = ["CHF", "EUR", "AED"], periodes = ["mois", "semaine", "jour", "an"] }) {
  const champs = ["commune", "autre_commune", "categorie", "transaction", "prix", "devise", "periode", "adresse", ...NOMBRES.map(([n]) => n), "notes"];
  return {
    version: VERSION_FLOW,
    screens: [{
      id: ECRAN,
      title: "Nouvelle annonce",
      terminal: true,
      success: true,
      data: {},
      layout: {
        type: "SingleColumnLayout",
        children: [
          { type: "Dropdown", name: "commune", label: "Commune", required: true, "data-source": [...communes.map((c) => ({ id: identifiant(c.slug), title: court(c.nom, 30) })), { id: AUTRE, title: "Autre (dans les notes)" }].slice(0, 200) },
          { type: "TextInput", name: "autre_commune", label: "Autre commune", required: false, "helper-text": "Si elle n'est pas dans la liste" },
          { type: "Dropdown", name: "categorie", label: "Type de bien", required: true, "data-source": categories.map((t) => ({ id: identifiant(t), title: court(t, 30) })) },
          { type: "RadioButtonsGroup", name: "transaction", label: "Vente ou location", required: true, "data-source": [{ id: "vente", title: "Vente" }, { id: "location", title: "Location" }] },
          { type: "TextInput", name: "prix", label: "Prix ou loyer", "input-type": "number", required: false, "helper-text": "Vide : prix sur demande" },
          { type: "Dropdown", name: "devise", label: "Devise", required: false, "data-source": devises.map((d) => ({ id: d, title: d })) },
          { type: "Dropdown", name: "periode", label: "Loyer par", required: false, "data-source": periodes.map((p) => ({ id: p, title: p })) },
          { type: "TextInput", name: "adresse", label: "Adresse affichée", required: true, "helper-text": "Ex. 1223 Cologny, Genève" },
          ...NOMBRES.map(([name, label]) => ({ type: "TextInput", name, label, "input-type": "number", required: false })),
          { type: "TextArea", name: "notes", label: "Le bien en mots", required: false, "helper-text": "Atouts, état, vue, ce qui compte" },
          { type: "Footer", label: "Envoyer", "on-click-action": { name: "complete", payload: Object.fromEntries(champs.map((c) => [c, `\${form.${c}}`])) } },
        ],
      },
    }],
  };
}

/** Les champs rendus par le formulaire (response_json), nettoyés : {commune, categorie, …} ; null si illisible. */
export function lireReponseFormulaire(texte) {
  let v;
  try {
    v = typeof texte === "string" ? JSON.parse(texte) : texte;
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const f = {};
  for (const [k, val] of Object.entries(v)) {
    if (k === "flow_token" || val == null) continue;
    const t = court(String(val), k === "notes" ? 2000 : 120);
    if (t && !/^\$\{form\./.test(t)) f[k] = t;
  }
  // Les identifiants des listes redeviennent ceux du site : le slug de la commune, le nom du type.
  if (f.commune && f.commune !== AUTRE) f.commune = f.commune.replace(/_/g, "-");
  // « Autre » dans la liste, et la commune écrite à côté : c'est elle.
  if (f.autre_commune && (!f.commune || f.commune === AUTRE)) f.commune = f.autre_commune;
  delete f.autre_commune;
  if (f.categorie) f.categorie = CATEGORIES.find((t) => identifiant(t) === f.categorie) ?? f.categorie;
  return Object.keys(f).length ? f : null;
}

/** Ce qu'Alix lit d'un formulaire rempli. */
export function texteFormulaire(f) {
  const prix = f.prix ? `${f.prix} ${f.devise || "CHF"}${f.transaction === "location" ? ` par ${f.periode || "mois"}` : ""}` : "sur demande";
  const parties = [
    `commune : ${f.commune === AUTRE ? "à préciser (voir les mots de la personne)" : f.commune || "?"}`,
    `type : ${f.categorie || "?"}`,
    f.transaction === "location" ? "à louer" : "à vendre",
    `prix : ${prix}`,
    `adresse affichée : ${f.adresse || "?"}`,
    ...NOMBRES.filter(([n]) => f[n]).map(([n, label, unite]) => `${label.replace(/ \(m²\)$/, "").toLowerCase()} : ${f[n]}${unite ? ` ${unite}` : ""}`),
  ];
  return sansArtefacts(`[Formulaire « Nouvelle annonce » rempli :] ${parties.join(" ; ")}.${f.notes ? `\nCe qu'elle dit du bien : « ${f.notes} »` : ""}\n[Prépare le brouillon avec preparer_annonce, avec ces faits tels quels et les photos reçues ; demande ce qui manque.]`);
}

export const CONSIGNES_FORMULAIRE = `

# Le formulaire « Nouvelle annonce »
- La personne veut créer une annonce et n'a pas encore tout donné, ou demande le formulaire : formulaire_annonce. Elle le remplit dans WhatsApp (commune, type, vente ou location, prix, adresse, surfaces, ses mots sur le bien). Tu peux aussi prendre une annonce dictée sans formulaire, comme avant.
- À son envoi, il t'arrive sous la forme « [Formulaire « Nouvelle annonce » rempli :] … » : preparer_annonce avec ces faits tels quels, puis le brouillon et le oui, comme d'habitude.`;

export const OUTIL_FORMULAIRE = {
  name: "formulaire_annonce",
  description: "Envoie à la personne le formulaire « Nouvelle annonce » à remplir dans WhatsApp (commune, type, vente ou location, prix, adresse, surfaces, ses mots sur le bien).",
  parameters: { type: "object", additionalProperties: false, properties: { introduction: { type: "string", description: "Une phrase courte au-dessus du bouton." } } },
};

/** L'outil formulaire_annonce ; `etat` : celui d'annonces.js. */
export async function outilFormulaire(env, nom, e, etat) {
  if (nom !== OUTIL_FORMULAIRE.name) return null;
  if (!env.FLOW_ANNONCE) return "Le formulaire n'est pas encore publié : demande les informations ici, en une seule question.";
  await envoyerFlow(env, etat.numero, {
    flowId: env.FLOW_ANNONCE,
    corps: sansArtefacts(court(e.introduction, 300) || "Le formulaire de la nouvelle annonce : quelques champs, puis je prépare le brouillon."),
    bouton: "Remplir",
    jeton: `annonce:${Date.now()}`,
    ecran: ECRAN,
  });
  return "Formulaire envoyé. Dis-le en une phrase ; le brouillon viendra quand il sera rempli.";
}
