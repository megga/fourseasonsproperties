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
  // Les trois langues en même temps, pas l'une après l'autre (Julien, 14.11.2026 : plus vite).
  const essais = (await Promise.all(autorisees.map((language) => env.AI.run(WHISPER, { ...base, language })
    .then((r) => ({ r, c: confiance(r) }))
    .catch((e) => (console.error("whisper", language, e.message), null))))).filter(Boolean);
  const meilleur = essais.sort((a, b) => b.c - a.c)[0];
  return nettoyer(meilleur ? meilleur.r : premier);
}

export async function transcrire(env, id) {
  return transcrireOctets(env, await telechargerMedia(env, id));
}

/** Les mots et l'humeur d'un vocal, téléchargé une seule fois : {texte, humeur}. */
// L'humeur (Gemini) ne retarde pas la réponse : une fois les mots transcrits, on l'attend au plus
// une seconde et demie ; au-delà, Alix répond sans elle.
export const GRACE_HUMEUR = 1500;

export async function ecouterVocal(env, id, options = {}) {
  const audio = await telechargerMedia(env, id);
  const humeurP = ecouterHumeur(env, audio, "audio/ogg").catch(() => null);
  const texte = await transcrireOctets(env, audio, options);
  const humeur = await Promise.race([humeurP, new Promise((r) => setTimeout(() => r(null), options.grace ?? GRACE_HUMEUR))]);
  return { texte, humeur };
}
