// Les visiteurs, du côté de Greg (Julien, 13.11.2026 : « une discussion quasi
// en temps réel : si jamais il y a un doute, elle contacte Greg sur son
// numéro »). Alix lui écrit sur son WhatsApp :
//   - la fiche d'un nouveau contact (qui, ce qu'il veut, son lien wa.me) ;
//   - une question qu'elle ne peut pas trancher, avec un identifiant.
// Greg répond en mots ; repondre_visiteur fait partir sa réponse au visiteur,
// par la conversation de celui-ci (relayer). Dans les 24 heures de WhatsApp,
// un message libre ; au-delà, le modèle MODELE_DEMANDE, et le tout attend
// son prochain message.
import { annoncerMessage } from "../annoncer.js";
import { CHARGE, variablesModele } from "../demandes.js";
import { court } from "../gestion.js";
import { envoyerModele, envoyerTexte } from "../meta.js";
import { sansArtefacts } from "../typographie.js";

export const CHARGE_VISITEUR = `${CHARGE}v`;
const QUI = { acheteur: "acheteur", locataire: "locataire", vendeur: "propriétaire qui vend", bailleur: "propriétaire qui loue", agent: "agent immobilier", autre: "autre" };
const lien = (numero) => `https://wa.me/${String(numero).replace(/\D/g, "")}`;

export const OUTIL_REPONDRE_VISITEUR = {
  name: "repondre_visiteur",
  description: "Fait partir au visiteur un message de Greg : la réponse à une question qu'Alix lui a posée, un complément, ou un message pour un visiteur dont Greg a reçu la fiche (Contexte). Ou clôt une question sans rien envoyer, si Greg s'en charge lui-même.",
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      question: { type: "string", description: "L'identifiant de la question, tel que dans le Contexte (ex. K7Q), s'il y en a une." },
      visiteur: { type: "string", description: "Sans question : le nom ou le numéro du visiteur, tel que dans le Contexte." },
      message: { type: "string", description: "Le message pour le visiteur, dans sa langue, de la part de Greg, avec les mots de Greg et rien de plus (« Greg me confirme que la villa est disponible ; il vous propose une visite samedi à 10 h. »)." },
      clore: { type: "boolean", description: "Vrai si Greg s'en occupe lui-même (« je l'appelle ») : rien ne part au visiteur." },
    },
  },
};

export const CONSIGNES_VISITEURS_GREG = `

# Les personnes qui écrivent à Alix
D'autres que Greg et ses partenaires écrivent à Alix : des clients possibles, des propriétaires, des agents. Alix les accueille, envoie à Greg leur fiche, et lui pose ses questions quand elle a un doute. Les questions ouvertes sont dans le Contexte, avec leur identifiant.
- Greg répond à une question (« dis-lui que la villa est libre, visite samedi 10 h ») : repondre_visiteur, avec l'identifiant (ou, sans question ouverte, le nom du visiteur dont il a reçu la fiche) et le message pour le visiteur, dans sa langue, de la part de Greg, avec les mots de Greg et rien de plus. Plusieurs questions ouvertes et ce n'est pas clair : demande laquelle.
- Un complément ou une précision après coup (« précise-lui que c'est le 21 ») : repondre_visiteur avec le même identifiant, même si la question a déjà sa réponse.
- « Je l'appelle », « laisse, je m'en occupe » : repondre_visiteur avec clore.
- Un agent à garder comme partenaire : ajouter_partenaire, avec son prénom et son nom.`;

/** Le message pour Greg : la fiche d'un contact, ou une question. */
// La fiche d'un visiteur pour Greg, lisible d'un coup d'œil (Julien, 14.11.2026 : « améliore
// l'affichage, très important ») : qui, ce qu'il cherche, les biens, ce qu'il faut savoir, et
// comment lui écrire, chaque bloc sous son titre en gras.
const bloc = (titre, lignes) => {
  const l = (Array.isArray(lignes) ? lignes : [lignes]).map((x) => String(x ?? "").trim()).filter(Boolean);
  return l.length ? [`*${titre}*`, ...l].join("\n") : "";
};
const liste = (v) => (Array.isArray(v) ? v : String(v ?? "").split(/\n+/)).map((x) => String(x).trim().replace(/^[-•]\s*/, "")).filter(Boolean);

export function texteVisiteur(item) {
  const qui = [item.nom ? `*${item.nom}*` : "", item.profil ? QUI[item.profil] || item.profil : ""].filter(Boolean).join(", ") || "Un visiteur";
  const ecrire = `Lui écrire : ${lien(item.numero)}`;
  if (item.genre === "question") {
    return [
      `*Question d'un visiteur* (${item.id})`,
      `${qui}, ${item.numero}`,
      `« ${item.question} »`,
      `Réponds-moi ici, je lui transmets (question ${item.id}). Ou ${ecrire.charAt(0).toLowerCase()}${ecrire.slice(1)}`,
    ].join("\n\n");
  }
  const biens = liste(item.biens).map((b) => `- ${b}`);
  return [
    `*Nouveau contact sur WhatsApp*\n${qui}, ${item.numero}`,
    bloc("Recherche", item.recherche || item.resume),
    bloc(biens.length > 1 ? "Biens qui l'intéressent" : "Bien qui l'intéresse", biens),
    bloc("À savoir", item.recherche ? item.resume : ""),
    [item.langue ? `Langue : ${item.langue}` : "", ecrire].filter(Boolean).join("\n"),
  ].filter(Boolean).join("\n\n");
}

/** Les quatre variables du modèle MODELE_DEMANDE, pour un visiteur. */
export function variablesVisiteur(item) {
  const sujet = item.genre === "question" ? `une question sur WhatsApp : ${item.question}` : `un nouveau contact sur WhatsApp (${QUI[item.profil] || "visiteur"})`;
  return variablesModele({ bien: sujet, nom: item.nom, email: "par WhatsApp", telephone: item.numero });
}

/** Envoie l'item à Greg : « livree », « modele » (bouton à toucher) ou « attente ». */
export async function livrerVisiteur(env, greg, item, ouverte) {
  if (ouverte) {
    try {
      await envoyerTexte(env, greg, sansArtefacts(texteVisiteur(item)));
      return "livree";
    } catch (e) {
      console.error("visiteur, message libre refusé", e.message);
    }
  }
  if (env.MODELE_DEMANDE) {
    try {
      await envoyerModele(env, greg, env.MODELE_DEMANDE, env.MODELE_LANGUE || "fr", variablesVisiteur(item), CHARGE_VISITEUR + (item.id || item.numero));
      return "modele";
    } catch (e) {
      console.error("visiteur, modèle refusé", e.message);
    }
  }
  // Sans le modèle des demandes : le modèle « Lire le message », pour que Greg sache qu'un visiteur attend.
  await annoncerMessage(env, greg, null);
  return "attente";
}

/** Le message « Contexte » de Greg : les questions des visiteurs encore ouvertes, et les contacts récents. */
export function contexteVisiteurs(liste, maintenant = Date.now()) {
  const recents = (liste || []).filter((x) => maintenant - x.recu < 3 * 86_400_000);
  const ouvertes = recents.filter((x) => x.genre === "question" && !x.repondu);
  const repondues = recents.filter((x) => x.genre === "question" && x.repondu).slice(-3);
  const contacts = recents.filter((x) => x.genre === "contact").slice(-5);
  return [
    ouvertes.length ? `Questions des visiteurs qui attendent la réponse de Greg (identifiant | qui | question) : ${ouvertes.map((q) => `${q.id} | ${q.nom || q.numero} | ${court(q.question, 200)}`).join(" ; ")}.` : "",
    repondues.length ? `Questions déjà répondues, où un complément peut encore partir : ${repondues.map((q) => `${q.id} | ${q.nom || q.numero} | ${court(q.question, 120)}`).join(" ; ")}.` : "",
    contacts.length ? `Contacts transmis par Alix ces derniers jours : ${contacts.map((c) => `${c.nom} (${QUI[c.profil] || c.profil}, ${c.numero})`).join(" ; ")}.` : "",
  ].filter(Boolean).join("\n");
}
