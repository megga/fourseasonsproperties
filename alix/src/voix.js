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
    body: JSON.stringify({ text: aDire(texte), voice: env.VOIX, output_type: "binary_output", voice_settings: { output_format: FORMAT } }),
  });
  return fichier(r, "Telnyx");
}

// ElevenLabs, appelé en direct, payé à l'usage chez ElevenLabs (Julien,
// 12.11.2026) : secret ELEVENLABS_API_KEY, voix ELEVENLABS_VOIX (son « Voice
// ID »), modèle ELEVENLABS_MODELE. Un modèle multilingue : la même voix parle
// français et anglais. Telnyx reste en secours.
const ELEVENLABS = "https://api.elevenlabs.io/v1/text-to-speech/";
export const FORMAT_ELEVENLABS = "opus_48000_64";

export async function synthetiserElevenLabs(env, texte, envoi = fetch) {
  const r = await envoi(`${ELEVENLABS}${encodeURIComponent(env.ELEVENLABS_VOIX)}?output_format=${FORMAT_ELEVENLABS}`, {
    method: "POST",
    headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({ text: aDire(texte), model_id: env.ELEVENLABS_MODELE || "eleven_multilingual_v2" }),
  });
  return fichier(r, "ElevenLabs");
}

const avecElevenLabs = (env) => Boolean(env.ELEVENLABS_API_KEY && env.ELEVENLABS_VOIX);
const avecTelnyx = (env) => Boolean(env.TELNYX_API_KEY && env.VOIX);

/** Alix a-t-elle une voix ? */
export const voixDisponible = (env) => avecElevenLabs(env) || avecTelnyx(env);

/** La réponse dite : ElevenLabs d'abord s'il est réglé, Telnyx en secours. */
export async function dire(env, texte, envoi = fetch) {
  if (avecElevenLabs(env)) {
    try {
      return await synthetiserElevenLabs(env, texte, envoi);
    } catch (e) {
      if (!avecTelnyx(env)) throw e;
      console.error("voix ElevenLabs, secours Telnyx :", e.message);
    }
  }
  return synthetiser(env, texte, envoi);
}
