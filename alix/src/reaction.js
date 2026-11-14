// Les réactions d'Alix sur les messages de Greg (Julien, 12.11.2026) :
//   le coup d'œil  quand un tour traîne (une rédaction, une fiche, une
//                  recherche), un 👀 sur son message montre qu'elle s'en
//                  occupe ; il disparaît quand la réponse est partie ;
//   l'humeur       de temps en temps, pas tout le temps, une réaction comme
//                  le ferait une collègue (🎉 pour une vente, 😂 pour une
//                  blague, 💪 pour un coup dur). Gemini en juge, d'après ses
//                  mots et, pour un vocal, l'humeur entendue dans sa voix.
// Pour Greg et Julien ; depuis le 14.11.2026 (Julien), aussi pour les
// visiteurs et les partenaires, plus sobrement (CONSIGNE_REACTION_INVITE). Variable
// REACTIONS « oui » ; vide, aucune réaction. Gemini tourne pendant que Claude
// répond : la réaction n'allonge pas le tour.
import { humeurDite } from "./humeur.js";
import { envoyerReaction } from "./meta.js";

export const COUP_D_OEIL = "👀";
export const EMOJIS = ["👍", "❤️", "🙏", "🎉", "😂", "😮", "💪"];
export const OEIL = 8_000; // un tour plus long que ça : le coup d'œil
export const ECART = 3; // au moins trois tours entre deux réactions d'humeur
const DELAI = 6_000;

export const CONSIGNE_REACTION = `Tu aides Alix, l'assistante WhatsApp d'un courtier en immobilier de prestige à Genève (Greg), à décider si elle réagit à son message par un émoji, comme le ferait une collègue complice, de temps en temps seulement.
Réagis seulement quand le message porte une vraie émotion ou un moment à saluer : une bonne nouvelle (une vente, un mandat signé, une visite réussie), un remerciement chaleureux, une blague, un coup de fatigue ou d'agacement à soutenir, une vraie surprise. Jamais pour une demande ordinaire (chercher, modifier, une fiche, un rappel, une question), jamais pour un simple « ok » ou « merci ». Dans le doute, aucune réaction.
Émojis permis : ${EMOJIS.join(" ")}. Une vente ou un mandat : 🎉 ; un merci appuyé : ❤️ ou 🙏 ; une blague : 😂 ; une surprise : 😮 ; fatigue ou coup dur : 💪 ; un accord enthousiaste : 👍.
Rends un JSON : {"reaction": ""} ou {"reaction": "<un émoji de la liste>"}.`;

export const CONSIGNE_REACTION_INVITE = `Tu aides Alix, l'assistante WhatsApp de Four Seasons Properties (immobilier de prestige), à décider si elle réagit par un émoji au message d'une personne qui lui écrit (un client, un propriétaire, ou un agent immobilier partenaire), avec la retenue d'une professionnelle, rarement.
Réagis seulement à un remerciement chaleureux, à une bonne nouvelle (une offre acceptée, une visite qui s'est bien passée) ou à un accord enthousiaste. Jamais pour une demande, une question, un simple « ok » ou « merci » ; jamais d'humour ni de familiarité. Dans le doute, aucune réaction.
Émojis permis : 👍 🙏 ❤️ 🎉. Un merci appuyé : 🙏 ; une bonne nouvelle : 🎉 ; un accord enthousiaste : 👍.
Rends un JSON : {"reaction": ""} ou {"reaction": "<un émoji de la liste>"}.`;

const sansVariante = (e) => String(e ?? "").replace(/️/g, "").trim();

/** L'émoji rendu par Gemini, s'il est permis ; sinon "". */
export function lireReaction(texte) {
  try {
    const v = JSON.parse(String(texte ?? "").replace(/^```(?:json)?\s*|\s*```$/g, ""));
    const voulu = sansVariante(v?.reaction);
    return EMOJIS.find((e) => sansVariante(e) === voulu) ?? "";
  } catch {
    return "";
  }
}

/** L'émoji de l'humeur pour ce message, ou "" : sans clé, sans réponse à temps, ou rien à saluer. */
export async function choisirReaction(env, { texte, humeur = null, invite = false }, envoi = fetch) {
  if (!env.GEMINI_API_KEY || !String(texte ?? "").trim()) return "";
  const modele = env.GEMINI_MODELE || "gemini-3.6-flash";
  const dit = humeurDite(humeur);
  try {
    const r = await envoi(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": env.GEMINI_API_KEY, "content-type": "application/json" },
      signal: AbortSignal.timeout(DELAI),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: invite ? CONSIGNE_REACTION_INVITE : CONSIGNE_REACTION }] },
        contents: [{ role: "user", parts: [{ text: `Message ${invite ? "de la personne" : "de Greg"} : « ${String(texte).slice(0, 2000)} »${dit ? `\nHumeur entendue dans sa voix : ${dit}.` : ""}` }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: 400 },
      }),
    });
    if (!r.ok) throw new Error(`Gemini ${r.status}`);
    const parts = (await r.json()).candidates?.[0]?.content?.parts ?? [];
    return lireReaction(parts.map((p) => p.text ?? "").join(""));
  } catch (e) {
    console.error("réaction", e.message);
    return "";
  }
}

/**
 * Les réactions d'un tour sur le message `messageId` : armer() lance le coup
 * d'œil différé, humeur(émoji) le remplace, finir() retire le coup d'œil s'il
 * est resté seul. Rend true par finir() si une réaction d'humeur est partie.
 */
export function reactionsDuTour(env, numero, messageId, { delai = OEIL } = {}) {
  let minuterie = null;
  let reagi = false;
  let oeil = false;
  let fini = false;
  const reagir = (emoji) => envoyerReaction(env, numero, messageId, emoji).catch((e) => console.error("réaction", e.message));
  return {
    armer() {
      if (!messageId) return;
      minuterie = setTimeout(() => {
        if (reagi || fini) return;
        oeil = true;
        reagir(COUP_D_OEIL);
      }, delai);
    },
    async humeur(emoji) {
      if (!emoji || !messageId || fini) return;
      reagi = true;
      await reagir(emoji);
    },
    async finir() {
      clearTimeout(minuterie);
      if (fini) return reagi;
      fini = true;
      if (oeil && !reagi) await reagir("");
      return reagi;
    },
  };
}
