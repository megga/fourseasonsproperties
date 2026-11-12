// La voix d'Alix, la même que celle du support MEGGA : à un message vocal,
// Alix répond par un message vocal. Telnyx lit sa réponse et rend un vocal
// WhatsApp (Ogg/Opus) ; s'il rend un autre format, le fichier part comme un
// audio ordinaire. Sans TELNYX_API_KEY ou sans VOIX, Alix répond par écrit.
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

export async function synthetiser(env, texte, envoi = fetch) {
  const r = await envoi(ADRESSE, {
    method: "POST",
    headers: { authorization: `Bearer ${env.TELNYX_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ text: aDire(texte), voice: env.VOIX, output_type: "binary_output", voice_settings: { output_format: FORMAT } }),
  });
  if (!r.ok) throw new Error(`Telnyx ${r.status} ${(await r.text()).slice(0, 300)}`);
  const audio = new Uint8Array(await r.arrayBuffer());
  if (audio.length < 100) throw new Error("audio vide");
  const ogg = String.fromCharCode(...audio.subarray(0, 4)) === "OggS";
  return { audio, ogg, type: ogg ? "audio/ogg" : (r.headers.get("content-type") || "audio/mpeg").split(";")[0].trim() };
}
