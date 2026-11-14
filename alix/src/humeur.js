// L'humeur d'un vocal : pendant que Whisper transcrit les mots, Gemini écoute
// la voix (le ton, le débit, l'énergie) et dit dans quelle humeur la personne
// semble être. Alix s'y accorde, dans ses mots et dans sa voix, sans jamais
// la nommer (Julien, 12.11.2026 : « qu'elle s'aligne avec l'humeur de Greg »).
//
//   GEMINI_API_KEY  secret, la clé de l'API Gemini (Google AI Studio)
//   GEMINI_MODELE   variable, le modèle qui écoute (gemini-3.6-flash)
//
// Seulement pour Greg et Julien (ANNONCES_COMPTES), pas pour les
// partenaires. L'humeur ne sert qu'au tour de réponse : rien n'est retenu en
// mémoire durable. Sans clé, ou si Gemini ne répond pas à temps, Alix répond
// comme avant.

export const HUMEURS = ["calme", "pressé", "fatigué", "content", "enjoué", "contrarié", "inquiet", "neutre"];
const DELAI = 8_000;
const POIDS_MAX = 15_000_000;

const CONSIGNE = `Écoute ce message vocal WhatsApp. Ne transcris pas : juge seulement la voix (ton, débit, énergie, soupirs, rires), pas le sujet.
Rends un JSON : {"humeur": "…", "intensite": 1, 2 ou 3}.
humeur, une seule parmi : ${HUMEURS.join(", ")}. intensite : 1 à peine, 2 net, 3 très marqué. Dans le doute, « neutre » et 1.`;

function base64(octets) {
  let b = "";
  for (let i = 0; i < octets.length; i += 0x8000) b += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(b);
}

/** L'humeur lue dans la réponse de Gemini, ou null. */
export function lireHumeur(texte) {
  try {
    const v = JSON.parse(String(texte ?? "").replace(/^```(?:json)?\s*|\s*```$/g, ""));
    const humeur = String(v?.humeur ?? "").toLowerCase().normalize("NFC");
    const intensite = Math.round(Number(v?.intensite));
    if (!HUMEURS.includes(humeur)) return null;
    return { humeur, intensite: intensite >= 1 && intensite <= 3 ? intensite : 1 };
  } catch {
    return null;
  }
}

/** L'humeur d'un vocal ({humeur, intensite}), ou null : sans clé, trop lourd, ou sans réponse à temps. */
export async function ecouterHumeur(env, audio, type = "audio/ogg", envoi = fetch) {
  if (!env.GEMINI_API_KEY || !audio?.length || audio.length > POIDS_MAX) return null;
  const modele = env.GEMINI_MODELE || "gemini-3.6-flash";
  try {
    const r = await envoi(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": env.GEMINI_API_KEY, "content-type": "application/json" },
      signal: AbortSignal.timeout(DELAI),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: CONSIGNE }, { inline_data: { mime_type: String(type || "audio/ogg").split(";")[0], data: base64(audio) } }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: 400 },
      }),
    });
    if (!r.ok) throw new Error(`Gemini ${r.status} ${(await r.text()).slice(0, 200)}`);
    const parts = (await r.json()).candidates?.[0]?.content?.parts ?? [];
    return lireHumeur(parts.map((p) => p.text ?? "").join(""));
  } catch (e) {
    console.error("humeur", e.message);
    return null;
  }
}

const NUANCE = { 1: "légèrement", 2: "nettement", 3: "très" };
// Comment s'y accorder, humeur par humeur.
const ACCORD = {
  calme: "garde un ton posé et naturel",
  "pressé": "va droit au but, phrases courtes, aucune question superflue",
  "fatigué": "sois douce et posée, plus brève, propose de t'occuper du reste",
  content: "partage sa bonne humeur, chaleureuse et vive",
  "enjoué": "sois enjouée et complice, avec de l'élan",
  "contrarié": "reste calme et rassurante, sobre, concentrée sur la solution",
  inquiet: "rassure, avec des faits clairs et un ton apaisant",
  neutre: "garde ton ton habituel",
};

/** La consigne du tour pour DeepSeek, ou "" (humeur neutre ou inconnue). */
export function consigneHumeur(h) {
  if (!h || h.humeur === "neutre") return "";
  return `[La voix de la personne semble ${NUANCE[h.intensite] || ""} ${h.humeur} (estimé à l'écoute). Accorde-toi à son humeur : ${ACCORD[h.humeur]}. Ne la nomme jamais et ne la commente pas.]`.replace(/\s+/g, " ");
}

/** Pour la réécriture orale : « pressé (nettement) », ou "". */
export const humeurDite = (h) => (h && h.humeur !== "neutre" ? `${h.humeur} (${NUANCE[h.intensite] || "légèrement"})` : "");

export { base64 };
