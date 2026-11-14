// Alix écrit elle-même à un contact de Greg (Julien, 14.11.2026) : envoyer une
// annonce ou un message à une personne qui utilise WhatsApp, avec l'accord de
// Greg, sans qu'il ait à transférer.
//
// Le circuit, toujours en deux temps comme les gestes sensibles (masquer,
// mot de passe) :
//   1. envoyer_a_un_contact PRÉPARE : le texte exact et le destinataire sont
//      redits à Greg, qui doit répondre oui ;
//   2. confirmer_action, au message suivant, ENVOIE (executerEnvoi) : par le
//      Worker de la personne (ConversationVisiteur.remettre) :
//        - elle a écrit il y a moins de 24 heures : le texte part tel quel ;
//        - sinon, WhatsApp n'autorise qu'un modèle : MODELE_OUVERTURE (« Greg
//          souhaite vous transmettre… », bouton « Recevoir »), et le texte
//          attend. Il part dès que la personne touche le bouton.
//
// Jamais sans le oui de Greg. Pas à Greg lui-même, ni à un partenaire (leur
// circuit à eux existe). Au plus ENVOIS_PAR_JOUR par jour.
import { court, gestion, lienFiche } from "./gestion.js";
import { conversationVisiteurDe, registreDe } from "./joindre.js";
import { chiffres } from "./meta.js";
import { texteClient } from "./transfert.js";
import { sansArtefacts } from "./typographie.js";

export const ENVOIS_PAR_JOUR = 10;
export const CHARGE_ENVOI = "envoi:";

export const OUTIL_ENVOI = {
  name: "envoyer_a_un_contact",
  description: "Prépare l'envoi d'une annonce ou d'un message, directement par Alix, à une personne qui utilise WhatsApp (un client, un contact de Greg). Rien ne part avant le oui explicite de Greg : l'outil te rend le texte et le destinataire à lui redire, puis confirmer_action au message suivant. Seulement un numéro que Greg donne ; jamais Greg lui-même ni un partenaire.",
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["numero", "langue"],
    properties: {
      numero: { type: "string", description: "Le numéro WhatsApp de la personne, international (+41…), tel que Greg le donne." },
      nom: { type: "string", description: "Son prénom et son nom, s'ils sont connus." },
      langue: { type: "string", enum: ["fr", "en"], description: "La langue de la personne ; français par défaut." },
      slug: { type: "string", description: "Une annonce du site à lui envoyer (titre, chiffres clés, prix, lien ; le mot de passe d'un bien verrouillé y figure)." },
      texte: { type: "string", description: "Ou un message libre de Greg, dans ses mots et rien de plus ; avec slug, il précède l'annonce." },
    },
  },
};
export const NOM_ENVOI = OUTIL_ENVOI.name;

// Greg ou Julien (ANNONCES_COMPTES) : on ne l'importe pas d'annonces.js, qui importe ce fichier.
function estCourtier(env, numero) {
  try {
    return Object.keys(JSON.parse(env.ANNONCES_COMPTES || "{}")).some((n) => chiffres(n) === chiffres(numero));
  } catch {
    return false;
  }
}

const jour = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Zurich" }).format(new Date());

/** Un numéro international propre (« +41791234567 »), ou null. */
export function numeroPropre(brut) {
  const c = chiffres(brut);
  return c.length >= 9 && c.length <= 15 ? `+${c}` : null;
}

/** Ce qui est annoncé dans le modèle d'ouverture : « une annonce », « un message ». */
export const sujetOuverture = (e, langue) => (e.slug ? (langue === "en" ? "a listing" : "une annonce") : langue === "en" ? "a message" : "un message");

/** Prépare l'envoi : rend ce que l'on redit à Greg. Ne touche à rien d'autre qu'etat.aConfirmer. */
export async function preparerEnvoi(env, e, etat) {
  const langue = e.langue === "en" ? "en" : "fr";
  const numero = numeroPropre(e.numero);
  if (!numero) throw new Error("numéro illisible : demande-le à Greg en entier, avec l'indicatif (+41…)");
  if (estCourtier(env, numero)) throw new Error("c'est un numéro de Greg ou de Julien : rien à envoyer, parle-lui ici");
  if (env.PARTENAIRES && (await (await registreDe(env)).partenaire(numero))) throw new Error("c'est un partenaire de Greg : son circuit existe (fiche partenaire, quelques lignes), il ne passe pas par cet outil");
  const du = etat.envoisJour?.jour === jour() ? etat.envoisJour.n : 0;
  if (du >= ENVOIS_PAR_JOUR) throw new Error(`assez d'envois pour aujourd'hui (${ENVOIS_PAR_JOUR}) : à demain`);
  const libre = court(e.texte, 1200);
  if (!e.slug && !libre) throw new Error("il faut une annonce (slug) ou un texte à envoyer");

  let corps = libre;
  if (e.slug) {
    const slug = encodeURIComponent(e.slug);
    const { fiche } = await gestion(env, etat.compte, "GET", `/annonces/${slug}/fiche?langue=${langue}`);
    const acces = await gestion(env, etat.compte, "GET", `/annonces/${slug}/acces`);
    if (acces.prive && !acces.motDePasse) throw new Error("ce bien est verrouillé mais sans mot de passe enregistré : propose acces_annonce (changer)");
    const annonce = texteClient(fiche, { lien: lienFiche(env, e.slug, langue), motDePasse: acces.prive ? acces.motDePasse : null, langue });
    corps = libre ? `${libre}\n\n${annonce}` : annonce;
  }
  corps = sansArtefacts(corps);
  const nom = court(e.nom, 80);
  // Le texte exact est gardé ici : le modèle ne le réécrit pas à l'envoi.
  etat.aConfirmer = {
    action: "envoyer à un contact", slug: e.slug || "contact", tour: etat.tour,
    envoi: { numero, nom, langue, texte: corps, sujet: sujetOuverture(e, langue) },
  };
  return [
    `À confirmer (envoi à ${nom || numero}, ${numero}) : voici le message exact qui partira, de la part d'Alix.`,
    "--- début du message ---", corps, "--- fin du message ---",
    "Redis à Greg à qui il part et ce qu'il contient, sans rien changer, et demande un oui explicite.",
    `N'appelle confirmer_action (slug « ${e.slug || "contact"} ») qu'au message suivant, après ce oui. Si la personne n'a pas écrit depuis 24 heures, un message d'ouverture part d'abord et le texte attend qu'elle touche « Recevoir ».`,
  ].join("\n");
}

/** L'envoi confirmé (confirmer_action, dans annonces.js). */
export async function executerEnvoi(env, attente, etat) {
  const { numero, nom, langue, texte, sujet } = attente.envoi;
  const du = etat.envoisJour?.jour === jour() ? etat.envoisJour.n : 0;
  if (du >= ENVOIS_PAR_JOUR) throw new Error(`assez d'envois pour aujourd'hui (${ENVOIS_PAR_JOUR})`);
  const r = await (await conversationVisiteurDe(env, numero)).remettre({ numero, texte, nom, langue, sujet });
  if (r === "envoye" || r === "ouverture") etat.envoisJour = { jour: jour(), n: du + 1 };
  if (r === "envoye") return `Message envoyé à ${nom || numero}. Dis-le en une phrase, sans le répéter.`;
  if (r === "ouverture") return `${nom || numero} n'a pas écrit depuis 24 heures : le message d'ouverture est parti, et ton texte part dès qu'elle touche « Recevoir ». Dis-le en une phrase.`;
  return `L'envoi à ${nom || numero} n'a pas pu partir (${r}). Dis-le à Greg : il peut lui écrire lui-même (https://wa.me/${chiffres(numero)}).`;
}
