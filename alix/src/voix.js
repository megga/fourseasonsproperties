// La voix d'Alix : à un message vocal, Alix répond par un message vocal.
// ElevenLabs la lit s'il est réglé, sinon Telnyx (et Telnyx en secours) ; le
// fichier rendu en Ogg/Opus part comme un vocal WhatsApp, un autre format
// comme un audio ordinaire. Sans aucune voix réglée, Alix répond par écrit.
const ADRESSE = "https://api.telnyx.com/v2/text-to-speech/speech";
export const FORMAT = "ogg-48khz-16bit-mono-opus";
const MAX = 1200; // au-delà, une réponse se lit mieux qu'elle ne s'écoute

const LIEN = /https?:\/\/\S+|www\.\S+|\b[a-z0-9-]+\.(?:ch|com|fr)\/\S*/i;
const COURRIEL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
// Un téléphone commence par + ou 0 : un prix (« 4 200 000 CHF ») se dit.
const NUMERO = /(?:\+|\b0)\d[\d .-]{7,}\d/;

/** Ce qui se copie ou se clique (lien, e-mail, numéro) part aussi par écrit. */
export const aEcrire = (texte) => [LIEN, COURRIEL, NUMERO].some((r) => r.test(texte));

/** Le texte prononcé : sans liens, sans mise en forme, sans émojis. */
export function aDire(texte) {
  return String(texte ?? "")
    .replace(new RegExp(LIEN.source, "gi"), "")
    .replace(/[*_~`#>]/g, "")
    .replace(/\p{Extended_Pictographic}️?/gu, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

export const sePrete = (texte) => Boolean(aDire(texte)) && aDire(texte).length <= MAX;

// Les indications de jeu d'ElevenLabs (Eleven v3), entre crochets, en
// anglais : « [softly] Je comprends. » Le modèle les joue au lieu de les
// lire, si elles conviennent à la voix ; d'où une courte liste, essayée avec
// Elise. Actives seulement si ELEVENLABS_BALISES vaut « oui » (un modèle qui
// ne les connaît pas les lirait à voix haute) ; sinon, et pour Telnyx, ôtées.
export const BALISES = ["warmly", "softly", "calmly", "cheerfully", "reassuringly", "laughs softly"];
const BALISE = /\[([^\]\n]{1,40})\]\s*/g;
export const balisesActives = (env) => env.ELEVENLABS_BALISES === "oui";
export const sansBalises = (texte) => String(texte ?? "").replace(BALISE, "").replace(/[ \t]{2,}/g, " ").trim();
/** Seulement les indications connues, deux au plus ; les autres crochets partent. */
export function balisesPermises(texte) {
  let n = 0;
  return String(texte ?? "")
    .replace(BALISE, (tout, b) => (BALISES.includes(b.trim().toLowerCase()) && ++n <= 2 ? `[${b.trim().toLowerCase()}] ` : ""))
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** Le fichier rendu : un vocal WhatsApp s'il est en Ogg/Opus, sinon un audio ordinaire. */
async function fichier(r, fournisseur) {
  if (!r.ok) throw new Error(`${fournisseur} ${r.status} ${(await r.text()).slice(0, 300)}`);
  const audio = new Uint8Array(await r.arrayBuffer());
  if (audio.length < 100) throw new Error("audio vide");
  const ogg = String.fromCharCode(...audio.subarray(0, 4)) === "OggS";
  return { audio, ogg, type: ogg ? "audio/ogg" : (r.headers.get("content-type") || "audio/mpeg").split(";")[0].trim() };
}

export async function synthetiser(env, texte, envoi = fetch) {
  const r = await envoi(ADRESSE, {
    method: "POST",
    headers: { authorization: `Bearer ${env.TELNYX_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ text: aDire(sansBalises(texte)), voice: env.VOIX, output_type: "binary_output", voice_settings: { output_format: FORMAT } }),
  });
  return fichier(r, "Telnyx");
}

// ElevenLabs, appelé en direct, payé à l'usage chez ElevenLabs (Julien,
// 12.11.2026) : secret ELEVENLABS_API_KEY, modèle ELEVENLABS_MODELE.
//
// UNE VOIX PAR LANGUE. Une voix garde l'accent de la personne enregistrée :
// Sarah Eve, américaine, parle français avec un accent étranger (Julien :
// « québécois, horrible »). Alix choisit donc la voix d'après la langue de sa
// réponse :
//   - anglais : ELEVENLABS_VOIX (Sarah Eve) ;
//   - français : ELEVENLABS_VOIX_FR, une voix française d'ElevenLabs si elle
//     est réglée, sinon Vivienne HD chez Telnyx (VOIX), française d'origine.
// Si ElevenLabs ne répond pas, Telnyx lit.
const ELEVENLABS = "https://api.elevenlabs.io/v1/text-to-speech/";
export const FORMAT_ELEVENLABS = "opus_48000_64";

export async function synthetiserElevenLabs(env, texte, envoi = fetch, voix = env.ELEVENLABS_VOIX) {
  const r = await envoi(`${ELEVENLABS}${encodeURIComponent(voix)}?output_format=${FORMAT_ELEVENLABS}`, {
    method: "POST",
    headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({ text: balisesActives(env) ? balisesPermises(aDire(texte)) : aDire(sansBalises(texte)), model_id: env.ELEVENLABS_MODELE || "eleven_multilingual_v2" }),
  });
  return fichier(r, "ElevenLabs");
}

// La langue d'une réponse : des mots et des lettres qui ne trompent pas.
const MARQUES_FR = /[àâçéèêëîïôûùüÿœ]|\b(le|la|les|des|du|est|vous|je|nous|une|pour|avec|dans|sur|pas|bonjour|merci|c'est|j'ai)\b/gi;
const MARQUES_EN = /\b(the|and|you|your|is|are|for|with|this|that|hello|thanks|it's|i'm|have|will)\b/gi;
export function langue(texte) {
  const t = String(texte ?? "");
  return (t.match(MARQUES_EN) || []).length > (t.match(MARQUES_FR) || []).length ? "en" : "fr";
}

const avecElevenLabs = (env) => Boolean(env.ELEVENLABS_API_KEY && env.ELEVENLABS_VOIX);
const avecTelnyx = (env) => Boolean(env.TELNYX_API_KEY && env.VOIX);

/** Alix a-t-elle une voix ? */
export const voixDisponible = (env) => avecElevenLabs(env) || avecTelnyx(env);

/** La voix ElevenLabs de cette langue, ou null pour laisser lire Telnyx. */
export function voixElevenLabs(env, lang) {
  if (!env.ELEVENLABS_API_KEY) return null;
  if (lang === "fr") return env.ELEVENLABS_VOIX_FR || (avecTelnyx(env) ? null : env.ELEVENLABS_VOIX || null);
  return env.ELEVENLABS_VOIX || null;
}

/** La réponse dite, avec la voix de sa langue ; Telnyx en secours. */
export async function dire(env, texte, envoi = fetch) {
  const voix = voixElevenLabs(env, langue(texte));
  if (voix) {
    try {
      return await synthetiserElevenLabs(env, texte, envoi, voix);
    } catch (e) {
      if (!avecTelnyx(env)) throw e;
      console.error("voix ElevenLabs, secours Telnyx :", e.message);
    }
  }
  return synthetiser(env, texte, envoi);
}
