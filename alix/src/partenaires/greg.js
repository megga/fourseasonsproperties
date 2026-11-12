// Les partenaires, du côté de Greg : il les ajoute et les retire sur
// WhatsApp, reçoit chacune de leurs demandes, et choisit en un toucher ce
// qui leur part (une liste : un message interactif libre n'a que trois
// boutons, une liste en a jusqu'à dix).
//
//   fiche partenaire   la fiche PDF anonyme et sans prix
//   fiche normale      la fiche PDF à ses couleurs, prix compris
//   quelques lignes    type, commune, surfaces, chambres, atouts (vitrine.js)
//   rien               rien ne part
//
// Le choix revient par l'identifiant de la ligne touchée, traité ici sans
// DeepSeek : personne d'autre que Greg ne peut l'avoir, et le partenaire ne
// reçoit jamais rien sans lui. Hors des 24 heures de WhatsApp, la demande
// part par le modèle MODELE_ACCORD_PARTENAIRE (son bouton rouvre la
// conversation et la liste suit), sinon elle attend son prochain message.
import { compteDe } from "../annonces.js";
import { pdfDuSite, slugParReference } from "../fiche/site.js";
import { court } from "../gestion.js";
import { numeroInternational } from "../demandes.js";
import { conversationPartenaireDe, registreDe } from "../joindre.js";
import { envoyerListe, envoyerModele, envoyerTexte, televerserMedia } from "../meta.js";
import { criteresDe, decrireBien, lignesBien, lireVitrine } from "./vitrine.js";

export const CHARGE_ACCORD = "partenaire:";
export const PREFIXE_CHOIX = "pc:";

const OPTIONS = [
  { id: "partenaire", titre: "Fiche partenaire", description: "Sans prix, ni logo ni coordonnées", nomme: "la fiche partenaire (sans prix, anonyme)", part: "part" },
  { id: "normale", titre: "Fiche normale", description: "Avec le prix, votre logo et vos coordonnées", nomme: "la fiche normale", part: "part" },
  { id: "lignes", titre: "Quelques lignes", description: "Type, commune, surfaces et atouts, sans prix", nomme: "quelques lignes", part: "partent" },
  { id: "rien", titre: "Rien", description: "Je ne lui envoie rien", nomme: "rien", part: "part" },
];
const nommer = (option) => OPTIONS.find((o) => o.id === option)?.nomme || option;
const partir = (option) => OPTIONS.find((o) => o.id === option)?.part || "part";
const qui = (d) => `${d.nom}${d.agence ? ` (${d.agence})` : ""}`;

export const CONSIGNES_PARTENAIRES = `

# Les partenaires de Greg
Des agences et des indépendants de confiance écrivent à Alix pour savoir si Greg a un bien pour leur client. Alix ne leur donne jamais de prix ni d'adresse, et ne leur envoie rien sans l'accord de Greg.
- « Ajoute Marc Dupont, agence X, +41 79… » : ajouter_partenaire. « Retire Marc » : retirer_partenaire. « Qui sont mes partenaires ? » : lister_partenaires.
- Chaque demande d'un partenaire arrive seule, avec un choix à toucher pour chaque bien : fiche partenaire (sans prix, anonyme), fiche normale, quelques lignes, ou rien. Les demandes qui attendent un choix sont dans le Contexte.
- Si la personne répond en mots (« envoie-lui la fiche partenaire »), repondre_partenaire, seulement si elle nomme clairement ce qui part et pour quel bien ; dans le doute, demande. Un oui seul ne suffit pas : redemande lequel des quatre.`;

export const OUTILS_PARTENAIRES = [
  {
    name: "ajouter_partenaire",
    description: "Ajoute un partenaire de Greg (agence ou indépendant) : son numéro pourra interroger Alix sur les biens, sans prix ni adresse.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["nom", "numero"],
      properties: {
        nom: { type: "string", description: "Prénom et nom." },
        agence: { type: "string", description: "L'agence, s'il y en a une." },
        numero: { type: "string", description: "Le numéro WhatsApp, international de préférence (+41…)." },
      },
    },
  },
  {
    name: "retirer_partenaire",
    description: "Retire un partenaire : il ne peut plus interroger Alix, et rien de ce qui attendait ne lui part.",
    parameters: { type: "object", additionalProperties: false, required: ["qui"], properties: { qui: { type: "string", description: "Son nom ou son numéro." } } },
  },
  {
    name: "lister_partenaires",
    description: "Les partenaires de Greg, avec leur numéro.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
  {
    name: "repondre_partenaire",
    description: "Exécute le choix de Greg pour une demande de partenaire en attente, quand il le dit en mots au lieu de toucher la liste.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["reference", "choix"],
      properties: {
        reference: { type: "string", description: "La référence du bien, telle que dans le Contexte." },
        choix: { type: "string", enum: OPTIONS.map((o) => o.id), description: "partenaire : fiche sans prix et anonyme ; normale : fiche avec prix et coordonnées ; lignes : quelques lignes ; rien." },
        partenaire: { type: "string", description: "Le nom du partenaire, si plusieurs attendent pour ce bien." },
      },
    },
  },
];
export const NOMS_PARTENAIRES = new Set(OUTILS_PARTENAIRES.map((o) => o.name));

const plat = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const normaliser = (r) => String(r ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
const lignePartenaire = (p) => `${p.nom}${p.agence ? `, ${p.agence}` : ""}, ${p.numero}`;

/** Les outils de Greg pour ses partenaires. `qui` : {numero, compte} de la personne qui écrit. */
export async function outilPartenaires(env, nom, e, { numero, compte }) {
  if (!env.PARTENAIRES) throw new Error("le registre des partenaires n'est pas configuré");
  const registre = await registreDe(env);
  if (nom === "ajouter_partenaire") {
    const chiffres = numeroInternational(e.numero);
    if (!chiffres) throw new Error("numéro illisible : il le faut en entier, avec l'indicatif (+41…)");
    const tel = `+${chiffres}`;
    if (compteDe(env, tel)) throw new Error("ce numéro a déjà tous les droits (Greg ou Julien) : il ne peut pas être partenaire");
    const nomP = court(e.nom, 80);
    if (nomP.length < 2) throw new Error("il manque le nom du partenaire");
    const { partenaire, deja } = await registre.ajouter({ numero: tel, nom: nomP, agence: court(e.agence, 80), par: numero });
    const dedie = env.NUMERO_DEDIE === "oui";
    return `${deja ? "Partenaire mis à jour" : "Partenaire ajouté"} : ${lignePartenaire(partenaire)}. ${dedie ? "Ce numéro peut m'écrire dès maintenant." : "Ce numéro pourra m'écrire dès que le numéro dédié à Four Seasons sera en service : dis-le en une phrase."}`;
  }
  if (nom === "retirer_partenaire") {
    const tous = await registre.lister();
    const chiffres = numeroInternational(e.qui);
    const mot = plat(court(e.qui, 80));
    const trouves = chiffres ? tous.filter((p) => p.numero === `+${chiffres}`) : tous.filter((p) => mot && plat(`${p.nom} ${p.agence}`).includes(mot));
    if (!trouves.length) return `Aucun partenaire ne correspond à « ${court(e.qui, 80)} ». Partenaires : ${tous.map(lignePartenaire).join(" ; ") || "aucun"}.`;
    if (trouves.length > 1) return `Plusieurs partenaires correspondent : ${trouves.map(lignePartenaire).join(" ; ")}. Demande lequel.`;
    await registre.retirer(trouves[0].numero);
    return `Partenaire retiré : ${lignePartenaire(trouves[0])}. Ce numéro ne peut plus m'interroger, et rien de ce qui attendait ne lui part.`;
  }
  if (nom === "lister_partenaires") {
    const tous = await registre.lister();
    return tous.length ? `${tous.length} partenaire(s) :\n${tous.map(lignePartenaire).join("\n")}` : "Aucun partenaire pour l'instant.";
  }
  if (nom === "repondre_partenaire") {
    const option = OPTIONS.find((o) => o.id === e.choix);
    if (!option) throw new Error("choix inconnu : partenaire, normale, lignes ou rien");
    const ref = normaliser(e.reference);
    const mot = plat(court(e.partenaire, 80));
    const attente = (await registre.enAttente(numero)).flatMap((d) => d.propositions.filter((x) => !x.choix && normaliser(x.reference) === ref).map((x) => ({ d, x })));
    const choisis = mot ? attente.filter(({ d }) => plat(`${d.nom} ${d.agence}`).includes(mot)) : attente;
    if (!choisis.length) return `Aucune demande de partenaire n'attend de choix pour ${court(e.reference, 40)}.`;
    if (new Set(choisis.map(({ d }) => d.partenaire)).size > 1) return `Plusieurs partenaires attendent pour ${court(e.reference, 40)} : ${[...new Set(choisis.map(({ d }) => qui(d)))].join(" ; ")}. Demande pour lequel.`;
    const { d, x } = choisis[0];
    return executerChoix(env, { numero, compte }, d.id, x.rang, option.id);
  }
  throw new Error(`outil inconnu : ${nom}`);
}

/** Le message « Contexte » de Greg : les demandes qui attendent son choix. */
export function contextePartenaires(enAttente) {
  const lignes = (enAttente || []).filter(Boolean).flatMap((d) => d.propositions.filter((x) => !x.choix).map((x) => `${qui(d)}, référence ${x.reference} (${decrireBien(x.bien, { majuscule: false })})`));
  return lignes.length ? `Demandes de partenaires qui attendent un choix : ${lignes.join(" ; ")}.` : "";
}

/** Les deux variables du modèle MODELE_ACCORD_PARTENAIRE : le partenaire, les références. */
export const variablesAccord = (d) => [court(qui(d), 120), court(d.propositions.map((x) => x.reference).join(" et "), 120)];

/** La demande à Greg : une liste à choix par bien ; sans bien, une simple note. */
export async function proposer(env, greg, d) {
  if (!d.propositions.length) {
    const texte = d.recherche.startsWith("la référence")
      ? `${qui(d)} a demandé ${d.recherche} : aucun de vos biens en ligne ne l'a. Je le lui ai dit.`
      : `${qui(d)} a cherché pour un client ${d.recherche}. Aucun de vos biens ne correspond, même plus ou moins : je le lui ai dit.`;
    await envoyerTexte(env, greg, texte);
    return;
  }
  for (const x of d.propositions) {
    const corps = d.recherche.startsWith("la référence")
      ? `${qui(d)} demande la référence ${x.reference} : ${decrireBien(x.bien, { majuscule: false })}.\nQue puis-je lui transmettre ?`
      : x.rang === 0
      ? `${qui(d)} cherche pour un client ${d.recherche}.\nLa référence ${x.reference} correspond plus ou moins : ${decrireBien(x.bien, { majuscule: false })}.\nQue puis-je lui transmettre ?`
      : `Autre bien pour ${d.nom} : la référence ${x.reference}, ${decrireBien(x.bien, { majuscule: false })}.\nQue puis-je lui transmettre ?`;
    await envoyerListe(env, greg, {
      corps,
      bouton: "Choisir",
      section: `Pour ${x.reference}`,
      lignes: OPTIONS.map((o) => ({ id: `${PREFIXE_CHOIX}${d.id}:${x.rang}:${o.id}`, titre: o.titre, description: o.description })),
    });
  }
}

/** « pc:<demande>:<rang>:<option> » → ses trois parties, ou null. */
export function lireChoix(charge) {
  const m = /^pc:([a-z0-9]{4,20}):(\d):(partenaire|normale|lignes|rien)$/.exec(String(charge || ""));
  return m ? { id: m[1], rang: Number(m[2]), option: m[3] } : null;
}

/**
 * Exécute le choix de Greg et rend ce qu'Alix lui en dit. Le choix n'est
 * retenu qu'une fois ; un envoi qui échoue le libère, pour réessayer.
 */
export async function executerChoix(env, { numero: greg, compte }, id, rang, option) {
  const registre = await registreDe(env);
  const d = await registre.demande(id);
  const x = d?.propositions.find((p) => p.rang === Number(rang));
  if (!d || !x) return "Je ne retrouve plus cette demande : elle a plus d'un mois, ou elle a été effacée.";
  const r = await registre.reserver(id, rang, option);
  if (!r.ok) return `C'est déjà décidé pour la référence ${x.reference} (${d.nom}) : ${nommer(r.choix)}.`;
  try {
    if (!d.actif || !(await registre.partenaire(d.partenaire))) {
      await registre.terminer(id, rang, "retire");
      return `${d.nom} n'est plus dans vos partenaires : je ne lui envoie rien.`;
    }
    if (option === "rien") {
      await registre.terminer(id, rang, "rien");
      return `Entendu, je n'envoie rien à ${d.nom} pour la référence ${x.reference}.`;
    }
    // Le bien est-il toujours en ligne ? Vendu, masqué ou retiré entre la demande et le choix : rien ne part.
    const v = await lireVitrine(env, d.compte || compte, criteresDe({ reference: x.reference }));
    const bien = v.biens?.[0];
    if (!bien) {
      await registre.terminer(id, rang, "indisponible");
      return `La référence ${x.reference} n'est plus en ligne (vendue, masquée ou retirée) : je n'envoie rien à ${d.nom}.`;
    }
    let envoi;
    if (option === "lignes") envoi = { genre: "texte", texte: lignesBien(bien) };
    else {
      const slug = await slugParReference(env, d.compte || compte, x.reference);
      const pdf = await pdfDuSite(env, d.compte || compte, slug, { version: option === "partenaire" ? "anonyme" : "marque", sansPrix: option === "partenaire" });
      envoi = { genre: "document", media: await televerserMedia(env, pdf.octets, "application/pdf", pdf.nom), nom: pdf.nom };
    }
    const etat = await (await conversationPartenaireDe(env, d.partenaire)).livrer({ id, rang: x.rang, reference: x.reference, numero: d.partenaire, option, ...envoi });
    await registre.terminer(id, rang, etat);
    if (etat === "livree") return `Envoyé à ${d.nom} : ${nommer(option)}, pour la référence ${x.reference}.`;
    return `${d.nom} ne m'a pas écrit depuis plus de 24 heures : ${etat === "modele" ? "je lui ai dit que vous aviez répondu, et " : ""}${nommer(option)} ${partir(option)} dès son prochain message.`;
  } catch (e) {
    console.error("choix partenaire", e.message);
    await registre.terminer(id, rang, "liberer");
    return `L'envoi à ${d.nom} n'a pas pu partir (${court(e.message, 120)}). Touchez de nouveau votre choix pour réessayer.`;
  }
}

/**
 * Une demande de partenaire arrive chez Greg : la liste tout de suite dans
 * les 24 heures, sinon le modèle, sinon au prochain message. Rend
 * « notifiee », « modele » ou « attente ».
 */
export async function transmettreAGreg(env, greg, id, ouverte) {
  const registre = await registreDe(env);
  const d = await registre.demande(id);
  if (!d) return "inconnue";
  if (ouverte) {
    try {
      await proposer(env, greg, d);
      await registre.marquerDemande(id, "notifiee");
      return "notifiee";
    } catch (e) {
      console.error("partenaire, message libre refusé", e.message);
    }
  }
  if (d.propositions.length && env.MODELE_ACCORD_PARTENAIRE) {
    try {
      await envoyerModele(env, greg, env.MODELE_ACCORD_PARTENAIRE, env.MODELE_LANGUE || "fr", variablesAccord(d), CHARGE_ACCORD + id);
      await registre.marquerDemande(id, "modele");
      return "modele";
    } catch (e) {
      console.error("partenaire, modèle refusé", e.message);
    }
  }
  await registre.marquerDemande(id, "attente");
  return "attente";
}
