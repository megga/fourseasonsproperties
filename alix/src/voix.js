// La voix d'Alix : à un message vocal, Alix répond par un message vocal.
// ElevenLabs la lit s'il est réglé, sinon Telnyx (et Telnyx en secours) ; le
// fichier rendu en Ogg/Opus part comme un vocal WhatsApp, un autre format
// comme un audio ordinaire. Sans aucune voix réglée, Alix répond par écrit.
import { sansNomDeFamille } from "./typographie.js";

const ADRESSE = "https://api.telnyx.com/v2/text-to-speech/speech";
export const FORMAT = "ogg-48khz-16bit-mono-opus";
const MAX = 1200; // au-delà, une réponse se lit mieux qu'elle ne s'écoute

const LIEN = /https?:\/\/\S+|www\.\S+|\b[a-z0-9-]+\.(?:ch|com|fr)\/\S*/i;
const COURRIEL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
// Un téléphone commence par + ou 0 : un prix (« 4 200 000 CHF ») se dit.
const NUMERO = /(?:\+|\b0)\d[\d .-]{7,}\d/;
// Une référence de bien (« G8LR-2DW8 ») ne se lit pas : elle s'écrit.
const REFERENCE = /\b(?=[0-9A-Z]*\d)(?=[0-9A-Z]*[A-Z])[0-9A-Z]{4}-[0-9A-Z]{4}\b/;

/**
 * Ce qui part aussi par écrit après le vocal : seulement ce qui se copie ou
 * se clique (lien, e-mail, numéro, référence). Une réponse longue reste un
 * vocal seul (Julien, 12.11.2026 : « si j'envoie un vocal, vocal seul ») ;
 * Alix propose le détail par écrit, qui part si la personne le demande.
 */
export const aEcrire = (texte) => {
  const t = String(texte ?? "");
  return [LIEN, COURRIEL, NUMERO, REFERENCE].some((r) => r.test(t));
};

/**
 * Le texte d'un seul tenant pour la voix : pour Eleven, un retour à la ligne
 * fait un long temps, des points de suspension une pause qui traîne, et la
 * parole hache (doc d'ElevenLabs ; Julien, 12.11.2026 : « elle s'arrête, elle
 * reprend »).
 */
export const dUnTenant = (texte) => String(texte ?? "")
  .replace(/\s*(?:\.{3}|…)\s*$/g, ".")
  .replace(/\s*(?:\.{3}|…)\s*/g, " ")
  .replace(/\s+[-–—]\s+/g, ", ")
  .replace(/\s*\n+\s*/g, " ")
  .replace(/,\s*([.!?])/g, "$1")
  .replace(/,\s*,/g, ",")
  .replace(/[ \t]{2,}/g, " ")
  .trim();

/** Le texte prononcé : sans liens, sans mise en forme, sans émojis. */
export function aDire(texte) {
  return sansNomDeFamille(String(texte ?? ""))
    .replace(new RegExp(LIEN.source, "gi"), "")
    .replace(/[*_~`#>]/g, "")
    .replace(/\p{Extended_Pictographic}️?/gu, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

/** Les réglages de la voix ElevenLabs : stabilité (0,5 : le naturel), ressemblance, vitesse. */
export function reglagesVoix(env) {
  const nombre = (v, def, min, max) => {
    const n = Number(v);
    return v !== undefined && v !== "" && Number.isFinite(n) ? Math.min(Math.max(n, min), max) : def;
  };
  return { stability: nombre(env.ELEVENLABS_STABILITE, 0.5, 0, 1), similarity_boost: 0.75, speed: nombre(env.ELEVENLABS_VITESSE, 1, 0.7, 1.2) };
}

export const sePrete = (texte) => Boolean(aDire(texte)) && aDire(texte).length <= MAX;

// Les indications de jeu d'ElevenLabs (Eleven v3), entre crochets, en
// anglais : « [softly] Je comprends. » Le modèle les joue au lieu de les
// lire, si elles conviennent à la voix ; d'où une courte liste, essayée avec
// Elise. Actives seulement si ELEVENLABS_BALISES vaut « oui » (un modèle qui
// ne les connaît pas les lirait à voix haute) ; sinon, et pour Telnyx, ôtées.
export const BALISES = ["warmly", "softly", "calmly", "cheerfully", "reassuringly", "laughs softly"];
const BALISES_MAX = 1;
const BALISE = /\[([^\]\n]{1,40})\]\s*/g;
export const balisesActives = (env) => env.ELEVENLABS_BALISES === "oui";
export const sansBalises = (texte) => String(texte ?? "").replace(BALISE, "").replace(/[ \t]{2,}/g, " ").trim();
/** Seulement les indications connues, une au plus ; les autres crochets partent. */
export function balisesPermises(texte) {
  let n = 0;
  return String(texte ?? "")
    .replace(BALISE, (tout, b) => (BALISES.includes(b.trim().toLowerCase()) && ++n <= BALISES_MAX ? `[${b.trim().toLowerCase()}] ` : ""))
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
    body: JSON.stringify({ text: dUnTenant(aDire(sansBalises(texte))), voice: env.VOIX, output_type: "binary_output", voice_settings: { output_format: FORMAT } }),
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

// LA LANGUE EST IMPOSÉE (Julien, 14.11.2026 : « elle prend un accent québécois, il faut qu'elle
// tienne son accent français »). Sans langue, le modèle devine le parler d'après le style du
// texte : un français familier, au tutoiement, glissait vers l'accent québécois. language_code
// l'oblige à lire du français de France. Si le modèle refuse ce réglage (400 ou 422), on relit
// sans, et on le journalise.
const LANGUES_VOIX = new Set(["fr", "en", "es"]);

export async function synthetiserElevenLabs(env, texte, envoi = fetch, voix = env.ELEVENLABS_VOIX, lang = "") {
  const corps = {
    text: dUnTenant(balisesActives(env) ? balisesPermises(aDire(texte)) : aDire(sansBalises(texte))),
    model_id: env.ELEVENLABS_MODELE || "eleven_multilingual_v2",
    voice_settings: reglagesVoix(env),
  };
  const appeler = (c) => envoi(`${ELEVENLABS}${encodeURIComponent(voix)}?output_format=${FORMAT_ELEVENLABS}`, {
    method: "POST",
    headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "content-type": "application/json" },
    body: JSON.stringify(c),
  });
  if (!LANGUES_VOIX.has(lang)) return fichier(await appeler(corps), "ElevenLabs");
  const r = await appeler({ ...corps, language_code: lang });
  if (r.status === 400 || r.status === 422) {
    console.error("voix ElevenLabs : langue imposée refusée,", r.status, (await r.text()).slice(0, 200));
    return fichier(await appeler(corps), "ElevenLabs");
  }
  return fichier(r, "ElevenLabs");
}

// La langue d'une réponse : des mots et des lettres qui ne trompent pas.
const MARQUES_FR = /[àâçéèêëîïôûùüÿœ]|\b(le|la|les|des|du|est|vous|je|nous|une|pour|avec|dans|sur|pas|bonjour|merci|c'est|j'ai)\b/gi;
const MARQUES_EN = /\b(the|and|you|your|is|are|for|with|this|that|hello|thanks|it's|i'm|have|will)\b/gi;
const MARQUES_ES = /[¿¡ñ]|\b(el|los|las|una|está|estás|hola|gracias|cómo|muy|buenos|buenas|tengo|quiero|puedo|usted|también|pero|dónde|donde)\b/gi;
export function langue(texte) {
  const t = String(texte ?? "");
  const fr = (t.match(MARQUES_FR) || []).length, en = (t.match(MARQUES_EN) || []).length, es = (t.match(MARQUES_ES) || []).length;
  if (es > fr && es > en) return "es";
  return en > fr ? "en" : "fr";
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
  const lang = langue(texte);
  const voix = voixElevenLabs(env, lang);
  if (voix) {
    try {
      return await synthetiserElevenLabs(env, texte, envoi, voix, lang);
    } catch (e) {
      if (!avecTelnyx(env)) throw e;
      console.error("voix ElevenLabs, secours Telnyx :", e.message);
    }
  }
  return synthetiser(env, texte, envoi);
}
