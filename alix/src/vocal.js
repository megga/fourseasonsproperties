// Les messages vocaux sont transcrits par Whisper sur Workers AI, chez
// Cloudflare : Alix lit ce que la personne a dit.
import { telechargerMedia } from "./meta.js";

export const WHISPER = "@cf/openai/whisper-large-v3-turbo";

function base64(octets) {
  let b = "";
  for (let i = 0; i < octets.length; i += 0x8000) b += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(b);
}

export async function transcrire(env, id) {
  const audio = await telechargerMedia(env, id);
  const r = await env.AI.run(WHISPER, { audio: base64(audio), task: "transcribe", vad_filter: true });
  return String(r?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 4000);
}
