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
//
// Phase 2 : une règle par partenaire (« pour Marc, toujours la fiche ») est
// l'accord de Greg donné d'avance. La demande ne le sollicite plus : la règle
// s'applique, et Greg en reçoit seulement la note. Les recherches gardées
// (registre.js, reseau.js) se listent et se closent ici.
import { compteDe } from "../annonces.js";
import { pdfDuSite, slugParReference } from "../fiche/site.js";
import { court } from "../gestion.js";
import { numeroInternational } from "../demandes.js";
import { conversationPartenaireDe, registreDe } from "../joindre.js";
import { bloc, blocs, phrase } from "../affichage.js";
import { envoyerListe, envoyerModele, envoyerTexte, televerserMedia } from "../meta.js";
import { criteresDe, decrireBien, lignesBien, lireVitrine } from "./vitrine.js";

export const CHARGE_ACCORD = "partenaire:";
export const PREFIXE_CHOIX = "pc:";

const OPTIONS = [
  { id: "partenaire", titre: "Fiche partenaire", description: "Sans prix, ni logo ni coordonnées", nomme: "la fiche partenaire (sans prix, anonyme)", part: "part" },
  { id: "normale", titre: "Fiche normale", description: "Avec le prix, ton logo et tes coordonnées", nomme: "la fiche normale", part: "part" },
  { id: "lignes", titre: "Quelques lignes", description: "Type, commune, surfaces et atouts, sans prix", nomme: "quelques lignes", part: "partent" },
  { id: "rien", titre: "Rien", description: "Je ne lui envoie rien", nomme: "rien", part: "part" },
];
const nommer = (option) => OPTIONS.find((o) => o.id === option)?.nomme || option;
const partir = (option) => OPTIONS.find((o) => o.id === option)?.part || "part";
const qui = (d) => `${d.nom}${d.agence ? ` (${d.agence})` : ""}`;
const jourCourt = (t) => new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", day: "numeric", month: "long" }).format(t);
const REGLE_DITE = { partenaire: "toujours la fiche partenaire (sans prix, anonyme)", normale: "toujours la fiche normale", lignes: "toujours quelques lignes", rien: "ne jamais rien lui envoyer" };

export const CONSIGNES_PARTENAIRES = `

# Les partenaires de Greg
Des agences et des indépendants de confiance écrivent à Alix pour savoir si Greg a un bien pour leur client. Alix ne leur donne jamais de prix ni d'adresse, et ne leur envoie rien sans l'accord de Greg.
- « Ajoute Marc Dupont, agence X, +41 79… » : ajouter_partenaire, avec le prénom ET le nom de famille, séparés. S'il en manque un (« ajoute Marc, +41… »), demande-le avant d'ajouter ; n'invente jamais un nom. « Retire Marc » : retirer_partenaire ; le partenaire n'a alors plus accès. « Qui sont mes partenaires ? » : lister_partenaires (par ordre alphabétique du nom de famille).
- Chaque demande d'un partenaire arrive seule, avec un choix à toucher pour chaque bien : fiche partenaire (sans prix, anonyme), fiche normale, quelques lignes, ou rien. Les demandes qui attendent un choix sont dans le Contexte.
- Si la personne répond en mots (« envoie-lui la fiche partenaire »), repondre_partenaire, seulement si elle nomme clairement ce qui part et pour quel bien ; dans le doute, demande. Un oui seul ne suffit pas : redemande lequel des quatre.
- Une règle par partenaire, pour ne pas être sollicité à chaque fois (« pour Marc, toujours la fiche partenaire », « pour Sophie, toujours quelques lignes », « pour Marc, demande-moi de nouveau ») : regle_partenaire. « Toujours la fiche » sans plus : demande laquelle, partenaire (sans prix, anonyme) ou normale. La règle vaut pour chaque bien, off-market compris, et Greg reçoit une note de chaque envoi.
- Alix garde trois mois les recherches des clients des partenaires : quand un bien entre en ligne, Greg apprend quels partenaires avaient un client pour lui. « Qu'est-ce que mes partenaires cherchent ? » : recherches_partenaires. « Le client de Marc a trouvé » : clore_recherche, avec l'identifiant de sa recherche.`;

export const OUTILS_PARTENAIRES = [
  {
    name: "ajouter_partenaire",
    description: "Ajoute un partenaire de Greg (agence ou indépendant) : son numéro pourra interroger Alix sur les biens, sans prix ni adresse.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["prenom", "nom", "numero"],
      properties: {
        prenom: { type: "string", description: "Son prénom, tel que Greg le donne. Obligatoire : s'il manque, le demander." },
        nom: { type: "string", description: "Son nom de famille, tel que Greg le donne. Obligatoire : s'il manque, le demander." },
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
    description: "Les partenaires de Greg, avec leur numéro, par ordre alphabétique du nom de famille.",
    parameters: { type: "object", additionalProperties: false, properties: {} },
  },
  {
    name: "regle_partenaire",
    description: "Ce qui part d'office à un partenaire pour chaque bien qui l'intéresse, sans demander à Greg (qui reçoit une note) ; « demander » efface la règle.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["qui", "regle"],
      properties: {
        qui: { type: "string", description: "Son nom ou son numéro." },
        regle: { type: "string", enum: ["partenaire", "normale", "lignes", "rien", "demander"], description: "partenaire : fiche sans prix et anonyme ; normale : fiche avec prix et coordonnées ; lignes : quelques lignes ; rien : ne jamais rien lui envoyer ; demander : demander à Greg chaque fois." },
      },
    },
  },
  {
    name: "recherches_partenaires",
    description: "Les recherches des clients des partenaires qu'Alix garde (trois mois après la dernière fois), avec leur identifiant.",
    parameters: { type: "object", additionalProperties: false, properties: { qui: { type: "string", description: "Un partenaire seulement, par son nom ; vide pour tous." } } },
  },
  {
    name: "clore_recherche",
    description: "Clôt une recherche gardée (le client a trouvé, ou ne cherche plus) : aucun bien ne lui sera plus signalé.",
    parameters: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string", description: "L'identifiant de la recherche (recherches_partenaires)." } } },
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
const lignePartenaire = (p) => `${p.nom}${p.agence ? `, ${p.agence}` : ""}, ${p.numero}${p.regle ? ` (règle : ${REGLE_DITE[p.regle]})` : ""}`;

/** Le partenaire désigné par son nom ou son numéro : {p} ou {texte} (aucun, plusieurs). */
async function trouverPartenaire(registre, designation) {
  const tous = await registre.lister();
  const chiffres = numeroInternational(designation);
  const mot = plat(court(designation, 80));
  const trouves = chiffres ? tous.filter((p) => p.numero === `+${chiffres}`) : tous.filter((p) => mot && plat(`${p.nom} ${p.agence}`).includes(mot));
  if (!trouves.length) return { texte: `Aucun partenaire ne correspond à « ${court(designation, 80)} ». Partenaires : ${tous.map(lignePartenaire).join(" ; ") || "aucun"}.` };
  if (trouves.length > 1) return { texte: `Plusieurs partenaires correspondent : ${trouves.map(lignePartenaire).join(" ; ")}. Demande lequel.` };
  return { p: trouves[0] };
}

/** Les outils de Greg pour ses partenaires. `qui` : {numero, compte} de la personne qui écrit. */
export async function outilPartenaires(env, nom, e, { numero, compte }) {
  if (!env.PARTENAIRES) throw new Error("le registre des partenaires n'est pas configuré");
  const registre = await registreDe(env);
  if (nom === "ajouter_partenaire") {
    const chiffres = numeroInternational(e.numero);
    if (!chiffres) throw new Error("numéro illisible : il le faut en entier, avec l'indicatif (+41…)");
    const tel = `+${chiffres}`;
    if (compteDe(env, tel)) throw new Error("ce numéro a déjà tous les droits (Greg ou Julien) : il ne peut pas être partenaire");
    // Prénom et nom de famille, tous deux obligatoires (Julien, 13.11.2026) :
    // ils guident la liste des partenaires, triée par nom de famille.
    const prenom = court(e.prenom, 40);
    const famille = court(e.nom, 60);
    if (prenom.length < 2) throw new Error("il manque le prénom du partenaire : demande-le à Greg");
    if (famille.length < 2) throw new Error("il manque le nom de famille du partenaire : demande-le à Greg");
    const { partenaire, deja } = await registre.ajouter({ numero: tel, nom: `${prenom} ${famille}`, famille, agence: court(e.agence, 80), par: numero });
    const dedie = env.NUMERO_DEDIE === "oui";
    return `${deja ? "Partenaire mis à jour" : "Partenaire ajouté"} : ${lignePartenaire(partenaire)}. ${dedie ? "Ce numéro peut m'écrire dès maintenant." : "Ce numéro pourra m'écrire dès que le numéro dédié à Four Seasons sera en service : dis-le en une phrase."}`;
  }
  if (nom === "retirer_partenaire") {
    const { p, texte } = await trouverPartenaire(registre, e.qui);
    if (!p) return texte;
    await registre.retirer(p.numero);
    return `Partenaire retiré : ${lignePartenaire(p)}. Ce numéro ne peut plus m'interroger, rien de ce qui attendait ne lui part, et ses recherches ne sont plus suivies.`;
  }
  if (nom === "regle_partenaire") {
    const { p, texte } = await trouverPartenaire(registre, e.qui);
    if (!p) return texte;
    const apres = await registre.definirRegle(p.numero, e.regle);
    return e.regle === "demander"
      ? `Plus de règle pour ${apres.nom} : je te demanderai pour chaque bien.`
      : `Règle pour ${apres.nom} : ${REGLE_DITE[e.regle]}. Je ne te sollicite plus pour ses demandes ; tu reçois une note de chaque envoi.`;
  }
  if (nom === "recherches_partenaires") {
    const mot = plat(court(e.qui, 80));
    const actives = (await registre.recherchesActives()).filter((r) => !mot || plat(`${r.nom} ${r.agence}`).includes(mot));
    if (!actives.length) return "Aucune recherche de partenaire gardée en ce moment.";
    return [`${actives.length} recherche(s) gardée(s) (identifiant | partenaire | recherche | dernière fois) :`, ...actives.map((r) => `${r.id} | ${r.nom} | ${r.resume} | ${jourCourt(r.derniere)}`)].join("\n");
  }
  if (nom === "clore_recherche") {
    const r = await registre.clore(court(e.id, 40));
    return r ? `Recherche close : ${r.nom}, ${r.resume}. Plus aucun bien ne lui sera signalé.` : `Pas de recherche en cours ${court(e.id, 40)} : recherches_partenaires les donne.`;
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
    return (await executerChoix(env, { numero, compte }, d.id, x.rang, option.id)).texte;
  }
  throw new Error(`outil inconnu : ${nom}`);
}

/** Le message « Contexte » de Greg : les demandes qui attendent son choix. */
export function contextePartenaires(enAttente) {
  const lignes = (enAttente || []).filter(Boolean).flatMap((d) => d.propositions.filter((x) => !x.choix).map((x) => `${qui(d)}, référence ${x.reference} (${decrireBien(x.bien, { majuscule: false })})${d.suite ? `, bien entré en ligne pour sa recherche du ${jourCourt(d.suite.depuis)}` : ""}`));
  return lignes.length ? `Demandes de partenaires qui attendent un choix : ${lignes.join(" ; ")}.` : "";
}

/** Les deux variables du modèle MODELE_ACCORD_PARTENAIRE : le partenaire, les références. */
export const variablesAccord = (d) => [court(qui(d), 120), court(d.propositions.map((x) => x.reference).join(" et "), 120)];

/** La demande à Greg : une liste à choix par bien ; sans bien, une simple note. */
export async function proposer(env, greg, d) {
  if (!d.propositions.length) {
    const texte = d.recherche.startsWith("la référence")
      ? blocs(`*${qui(d)} a demandé une référence*`, bloc("Demande", phrase(d.recherche)), "Aucun de tes biens en ligne ne l'a : je le lui ai dit.")
      : blocs(`*${qui(d)} a cherché pour un client*`, bloc("Recherche", phrase(d.recherche)), "Aucun de tes biens ne correspond, même plus ou moins : je le lui ai dit.");
    await envoyerTexte(env, greg, texte);
    return;
  }
  for (const x of d.propositions) {
    const bien = decrireBien(x.bien, { majuscule: false });
    const corps = d.suite
      ? blocs(
          `*${qui(d)} avait un client pour ça*`,
          bloc(`Sa recherche du ${jourCourt(d.suite.depuis)}`, phrase(d.recherche)),
          bloc("Bien qui vient d'entrer en ligne", [`*${x.reference}*`, phrase(bien)]),
          "Que puis-je lui transmettre ?",
        )
      : d.recherche.startsWith("la référence")
      ? blocs(
          `*${qui(d)} demande une référence*`,
          bloc("Bien", [`*${x.reference}*`, phrase(bien)]),
          "Que puis-je lui transmettre ?",
        )
      : x.rang === 0
      ? blocs(
          `*${qui(d)} cherche pour un client*`,
          bloc("Recherche", phrase(d.recherche)),
          bloc("Bien qui correspond plus ou moins", [`*${x.reference}*`, phrase(bien)]),
          "Que puis-je lui transmettre ?",
        )
      : blocs(
          `*Autre bien pour ${d.nom}*`,
          bloc("Bien", [`*${x.reference}*`, phrase(bien)]),
          "Que puis-je lui transmettre ?",
        );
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
 * Exécute le choix de Greg (ou sa règle) : {etat, texte, court}. `texte` est
 * ce qu'Alix lui en dit après un toucher ; `court`, la ligne d'une note de
 * règle. Le choix n'est retenu qu'une fois ; un envoi qui échoue le libère,
 * pour réessayer.
 */
export async function executerChoix(env, { numero: greg, compte }, id, rang, option) {
  const registre = await registreDe(env);
  const d = await registre.demande(id);
  const x = d?.propositions.find((p) => p.rang === Number(rang));
  const fin = (etat, texte, ligne) => ({ etat, texte, court: ligne ?? texte });
  if (!d || !x) return fin("inconnue", "Je ne retrouve plus cette demande : elle a plus d'un mois, ou elle a été effacée.");
  const r = await registre.reserver(id, rang, option);
  if (!r.ok) return fin("deja", `C'est déjà décidé pour la référence ${x.reference} (${d.nom}) : ${nommer(r.choix)}.`);
  try {
    if (!d.actif || !(await registre.partenaire(d.partenaire))) {
      await registre.terminer(id, rang, "retire");
      return fin("retire", `${d.nom} n'est plus dans tes partenaires : je ne lui envoie rien.`);
    }
    if (option === "rien") {
      await registre.terminer(id, rang, "rien");
      return fin("rien", `Entendu, je n'envoie rien à ${d.nom} pour la référence ${x.reference}.`, `Rien ne part, pour la référence ${x.reference}.`);
    }
    // Le bien est-il toujours en ligne ? Vendu, masqué ou retiré entre la demande et le choix : rien ne part.
    const v = await lireVitrine(env, d.compte || compte, criteresDe({ reference: x.reference }));
    const bien = v.biens?.[0];
    if (!bien) {
      await registre.terminer(id, rang, "indisponible");
      return fin("indisponible", `La référence ${x.reference} n'est plus en ligne (vendue, masquée ou retirée) : je n'envoie rien à ${d.nom}.`, `La référence ${x.reference} n'est plus en ligne : rien ne part.`);
    }
    let envoi;
    if (option === "lignes") envoi = { genre: "texte", texte: lignesBien(bien) };
    else {
      const slug = await slugParReference(env, d.compte || compte, x.reference);
      const pdf = await pdfDuSite(env, d.compte || compte, slug, { version: option === "partenaire" ? "anonyme" : "marque", sansPrix: option === "partenaire" });
      envoi = { genre: "document", media: await televerserMedia(env, pdf.octets, "application/pdf", pdf.nom), nom: pdf.nom };
    }
    // Un bien entré en ligne pour une recherche gardée : le partenaire saura pourquoi il le reçoit.
    const suite = d.suite ? { recherche: d.recherche } : null;
    const etat = await (await conversationPartenaireDe(env, d.partenaire)).livrer({ id, rang: x.rang, reference: x.reference, numero: d.partenaire, option, ...(suite ? { suite } : {}), ...envoi });
    await registre.terminer(id, rang, etat);
    if (etat === "livree") return fin(etat, `Envoyé à ${d.nom} : ${nommer(option)}, pour la référence ${x.reference}.`, `Envoyé : ${nommer(option)}, pour la référence ${x.reference}.`);
    return fin(etat,
      `${d.nom} ne m'a pas écrit depuis plus de 24 heures : ${etat === "modele" ? "je lui ai dit que tu avais répondu, et " : ""}${nommer(option)} ${partir(option)} dès son prochain message.`,
      `Pour la référence ${x.reference}, ${nommer(option)} ${partir(option)} dès son prochain message (pas de message de sa part depuis 24 heures${etat === "modele" ? ", je lui ai dit que tu avais répondu" : ""}).`);
  } catch (e) {
    console.error("choix partenaire", e.message);
    await registre.terminer(id, rang, "liberer");
    return fin("echec", `L'envoi à ${d.nom} n'a pas pu partir (${court(e.message, 120)}). Touche de nouveau ton choix pour réessayer.`,
      `L'envoi de la référence ${x.reference} n'a pas pu partir (${court(e.message, 120)}) : dis-moi si je réessaie.`);
  }
}

/**
 * La règle du partenaire, s'il en a une : appliquée à chaque bien de la
 * demande, sans solliciter Greg ; rend la note qu'il reçoit, ou null (pas de
 * règle, partenaire retiré, ou rien à proposer).
 */
export async function appliquerRegle(env, greg, id) {
  const registre = await registreDe(env);
  const d = await registre.demande(id);
  if (!d?.regle || !d.actif || !d.propositions.length) return null;
  const premier = d.propositions[0];
  const entete = d.suite
    ? blocs(
        `*${qui(d)} avait un client pour ça*`,
        bloc(`Sa recherche du ${jourCourt(d.suite.depuis)}`, phrase(d.recherche)),
        bloc("Bien qui vient d'entrer en ligne", [`*${premier.reference}*`, phrase(decrireBien(premier.bien, { majuscule: false }))]),
      )
    : d.recherche.startsWith("la référence")
    ? blocs(`*${qui(d)} demande une référence*`, bloc("Bien", [`*${premier.reference}*`, phrase(decrireBien(premier.bien, { majuscule: false }))]))
    : blocs(`*${qui(d)} cherche pour un client*`, bloc("Recherche", phrase(d.recherche)), bloc("Références", d.propositions.map((x) => x.reference).join(", ")));
  const lignes = [];
  for (const x of d.propositions) lignes.push((await executerChoix(env, { numero: greg, compte: d.compte }, id, x.rang, d.regle)).court);
  await registre.marquerDemande(id, "regle");
  return blocs(entete, bloc(`Ta règle pour ${d.nom}`, phrase(REGLE_DITE[d.regle])), lignes.join("\n"));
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
