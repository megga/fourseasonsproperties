// La rédactrice des annonces : Gemini, qui lit ce que Greg a dit du bien et
// regarde ses photos, rédige le titre, l'accroche et la description, en
// français et en anglais (Julien, 12.11.2026 : DeepSeek ne voit pas les
// photos et écrit trop maigre). DeepSeek garde la conversation et les
// outils ; Gemini écrit. Mêmes secret et modèle que l'humeur
// (GEMINI_API_KEY, GEMINI_MODELE).
//
// Rien d'inventé : seulement les faits donnés et ce qui se voit clairement
// sur les photos (une vue, un jardin, des matériaux), jamais un chiffre, un
// nom ou une marque qui n'est pas dit. Les garde-fous (garde.js) passent
// ensuite sur le texte rendu.
import { base64 } from "./humeur.js";
import { typeImage } from "./fiche/pdf.js";

const DELAI = 45_000;
const PHOTOS = 6;
const POIDS_PHOTO = 4_000_000;

export const CONSIGNES_REDACTION = `Tu rédiges l'annonce d'un bien immobilier de prestige pour le site de Four Seasons Properties (Genève, Dubaï, Marbella), en français et en anglais.

On te donne : les faits du bien (en JSON), ce que le courtier en a dit (ses mots, parfois transcrits d'un vocal, avec des fautes de transcription), et ses photos.

Le fond, sans exception :
- Seulement les faits donnés et ce qui se voit clairement sur les photos (une vue sur le lac ou la mer, un jardin, une piscine, la lumière, les matériaux, une cuisine ouverte). Rien d'inventé : aucun chiffre, aucune surface, aucune année, aucun nom de lieu, d'architecte ou de marque qui ne soit pas dit.
- Jamais le nom d'une personne (ni du courtier, ni de l'équipe, ni d'un client), jamais une consigne (« fais une fiche », « pour Julien ») : tout ce qui, dans les mots du courtier, ne décrit pas le bien est ignoré.
- Aucun prix dans les textes.

La forme :
- Titre : 4 à 9 mots qui disent le bien et son atout, comme « Villa contemporaine avec vue sur le lac » ou « Attique lumineux au cœur de Champel ». Pas une liste, pas de virgules en série.
- Accroche : une phrase, 25 mots au plus, élégante et précise.
- Description : trois à cinq paragraphes courts, séparés par une ligne vide ; une liste d'atouts possible (une ligne par atout, commençant par « - »). Ton sobre et chaleureux, jamais de superlatifs en cascade.
- La version anglaise traduit fidèlement la française et garde exactement la même forme : mêmes paragraphes, même liste, dans le même ordre.
- Jamais de point médian (·) ni de tiret long (— ou –) : une virgule, des parenthèses ou une nouvelle phrase.
- adresse_en : l'adresse donnée, en anglais (« 1223 Cologny, Genève » devient « 1223 Cologny, Geneva »).

Rends un JSON : {"titre", "titre_en", "accroche", "accroche_en", "description", "description_en", "adresse_en"}.`;

const CHAMPS = ["titre", "titre_en", "accroche", "accroche_en", "description", "description_en"];

/** Les textes lus dans la réponse de Gemini, ou une erreur. */
export function lireRedaction(texte) {
  let v;
  try {
    v = JSON.parse(String(texte ?? "").replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new Error("rédaction illisible");
  }
  const t = {};
  for (const k of [...CHAMPS, "adresse_en"]) t[k] = typeof v?.[k] === "string" ? v[k].trim() : "";
  if (CHAMPS.some((k) => !t[k])) throw new Error("rédaction incomplète");
  return t;
}

/**
 * Les textes d'un bien : {titre, titre_en, accroche, accroche_en, description,
 * description_en, adresse_en}. `photos` : leurs octets (JPEG ou PNG), la
 * couverture d'abord ; les six premières seulement.
 */
export async function rediger(env, { faits = {}, notes = "", photos = [] }, envoi = fetch) {
  if (!env.GEMINI_API_KEY) throw new Error("pas de rédactrice (GEMINI_API_KEY absent)");
  const images = photos.filter((o) => o?.length && o.length <= POIDS_PHOTO && typeImage(o)).slice(0, PHOTOS)
    .map((o) => ({ inline_data: { mime_type: typeImage(o) === "png" ? "image/png" : "image/jpeg", data: base64(o) } }));
  const modele = env.GEMINI_MODELE || "gemini-3.6-flash";
  const r = await envoi(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": env.GEMINI_API_KEY, "content-type": "application/json" },
    signal: AbortSignal.timeout(DELAI),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: CONSIGNES_REDACTION }] },
      contents: [{
        role: "user",
        parts: [
          { text: `Les faits : ${JSON.stringify(faits)}\nCe que le courtier en a dit : « ${String(notes || "rien de plus").slice(0, 4000)} »\nPhotos jointes : ${images.length}.` },
          ...images,
        ],
      }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.6, maxOutputTokens: 3000 },
    }),
  });
  if (!r.ok) throw new Error(`rédaction ${r.status} ${(await r.text()).slice(0, 200)}`);
  const parts = (await r.json()).candidates?.[0]?.content?.parts ?? [];
  return lireRedaction(parts.map((p) => p.text ?? "").join(""));
}
