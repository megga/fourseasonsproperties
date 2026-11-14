// Les messages vocaux sont transcrits par Whisper sur Workers AI, chez
// Cloudflare : Alix lit ce que la personne a dit. Pour Greg et Julien, Gemini
// écoute en même temps comment elle l'a dit (humeur.js).
import { telechargerMedia } from "./meta.js";
import { base64, ecouterHumeur } from "./humeur.js";

export const WHISPER = "@cf/openai/whisper-large-v3-turbo";

const CERTAIN = 0.6; // en dessous, la langue détectée par Whisper n'est qu'une hypothèse

const nettoyer = (r) => String(r?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 4000);
const confiance = (r) => {
  const l = (r?.segments ?? []).map((s) => s.avg_logprob).filter(Number.isFinite);
  return l.length ? l.reduce((a, b) => a + b, 0) / l.length : -Infinity;
};

/**
 * Whisper devine la langue seul, et se trompe sur un vocal court (« hola, cómo
 * estás » entendu comme de l'allemand : Alix répondait en allemand, Julien,
 * 14.11.2026). Quand la personne parle l'une des langues attendues (`autorisees`,
 * pour Greg : français, anglais, espagnol) et que Whisper en détecte une autre,
 * ou doute, on transcrit dans chacune et on garde la plus sûre.
 */
export async function transcrireOctets(env, audio, { autorisees = [] } = {}) {
  const base = { audio: base64(audio), task: "transcribe", vad_filter: true };
  const premier = await env.AI.run(WHISPER, base);
  if (!autorisees.length) return nettoyer(premier);
  const info = premier?.transcription_info ?? {};
  if (autorisees.includes(info.language) && (info.language_probability ?? 0) >= CERTAIN) return nettoyer(premier);
  const essais = [];
  for (const language of autorisees) {
    try {
      const r = await env.AI.run(WHISPER, { ...base, language });
      essais.push({ r, c: confiance(r) });
    } catch (e) {
      console.error("whisper", language, e.message);
    }
  }
  const meilleur = essais.sort((a, b) => b.c - a.c)[0];
  return nettoyer(meilleur ? meilleur.r : premier);
}

export async function transcrire(env, id) {
  return transcrireOctets(env, await telechargerMedia(env, id));
}

/** Les mots et l'humeur d'un vocal, téléchargé une seule fois : {texte, humeur}. */
export async function ecouterVocal(env, id, options = {}) {
  const audio = await telechargerMedia(env, id);
  const [texte, humeur] = await Promise.all([transcrireOctets(env, audio, options), ecouterHumeur(env, audio, "audio/ogg")]);
  return { texte, humeur };
}
