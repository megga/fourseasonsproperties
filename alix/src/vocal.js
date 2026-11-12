// Les messages vocaux sont transcrits par Whisper sur Workers AI, chez
// Cloudflare : Alix lit ce que la personne a dit. Pour Greg et Julien, Gemini
// écoute en même temps comment elle l'a dit (humeur.js).
import { telechargerMedia } from "./meta.js";
import { base64, ecouterHumeur } from "./humeur.js";

export const WHISPER = "@cf/openai/whisper-large-v3-turbo";

async function transcrireOctets(env, audio) {
  const r = await env.AI.run(WHISPER, { audio: base64(audio), task: "transcribe", vad_filter: true });
  return String(r?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 4000);
}

export async function transcrire(env, id) {
  return transcrireOctets(env, await telechargerMedia(env, id));
}

/** Les mots et l'humeur d'un vocal, téléchargé une seule fois : {texte, humeur}. */
export async function ecouterVocal(env, id) {
  const audio = await telechargerMedia(env, id);
  const [texte, humeur] = await Promise.all([transcrireOctets(env, audio), ecouterHumeur(env, audio, "audio/ogg")]);
  return { texte, humeur };
}
