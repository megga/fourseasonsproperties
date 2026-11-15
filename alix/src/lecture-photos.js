// Alix lit les photos que Greg lui envoie (Julien, 14.11.2026) : Gemini regarde
// chaque photo et dit en quelques mots ce qu'on y voit, la pièce ou l'extérieur,
// la vue (le lac, les montagnes, la mer, un jardin), l'état et ce qui frappe. Alix
// s'en sert pour rédiger l'annonce (« vue sur le lac », les pièces, l'état) sans
// que Greg ait à tout dicter. Ce qui est lu n'est qu'une aide : un fait qui compte
// se confirme avec Greg. Sans clé Gemini, ou s'il ne répond pas à temps, les
// photos arrivent comme avant, sans lecture.
import { base64 } from "./humeur.js";
import { telechargerMedia } from "./meta.js";
import { typeImage } from "./fiche/pdf.js";

const DELAI = 20_000;
const MAX_PHOTOS = 10;
const POIDS_PHOTO = 4_000_000;
const POIDS_TOTAL = 14_000_000;

export const CONSIGNE_LECTURE = `Voici des photos d'un bien immobilier de prestige, numérotées dans l'ordre (1, 2, 3…). Pour chacune, dis en français, en une ligne de quinze mots au plus, ce qu'on y voit d'utile pour une annonce : la pièce ou l'extérieur (séjour, cuisine, chambre, salle de bains, façade, jardin, piscine, terrasse), la vue si elle se voit (le lac, les montagnes, la mer, la ville, un parc), l'état (neuf, rénové, à rafraîchir) et ce qui frappe (hauteur sous plafond, cheminée, matériaux). Rien que ce qui se voit sur la photo : pas de supposition, pas de superlatif. Une photo floue, un plan ou une capture d'écran : dis-le simplement.
Rends un JSON : {"photos": ["ligne de la photo 1", "ligne de la photo 2", …]}, dans l'ordre.`;

/** Les lignes rendues, une par photo, ou null. */
export function lireLecture(texte, n) {
  try {
    const v = JSON.parse(String(texte ?? "").replace(/^```(?:json)?\s*|\s*```$/g, ""));
    const l = (Array.isArray(v?.photos) ? v.photos : []).map((x) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, 160));
    return l.length === n ? l : null;
  } catch {
    return null;
  }
}

/**
 * Lit les photos reçues (médias « image ») et pose sur chacune `lecture`, ce qu'on y voit.
 * Ne lance jamais d'erreur : sans lecture, les photos restent telles quelles.
 */
export async function lirePhotos(env, medias, envoi = fetch, octetsDe = null) {
  // octetsDe : les octets déjà en main (les photos sorties d'un PDF, photos-pdf.js).
  const photos = medias.filter((m) => m?.genre === "image" && (m.id || octetsDe) && !m.lecture).slice(0, MAX_PHOTOS);
  if (!env.GEMINI_API_KEY || !photos.length) return;
  try {
    const octets = [];
    let poids = 0;
    for (const m of photos) {
      const o = octetsDe ? octetsDe(m) ?? null : await telechargerMedia(env, m.id, POIDS_PHOTO).catch(() => null);
      if (o && o.length > POIDS_PHOTO) { octets.push(null); continue; }
      if (!o || poids + o.length > POIDS_TOTAL) { octets.push(null); continue; }
      octets.push(o);
      poids += o.length;
    }
    const lues = photos.map((m, i) => ({ m, o: octets[i] })).filter((x) => x.o);
    if (!lues.length) return;
    const modele = env.GEMINI_MODELE || "gemini-3.6-flash";
    const r = await envoi(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": env.GEMINI_API_KEY, "content-type": "application/json" },
      signal: AbortSignal.timeout(DELAI),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: CONSIGNE_LECTURE }, ...lues.map(({ o }) => ({ inline_data: { mime_type: typeImage(o) === "png" ? "image/png" : "image/jpeg", data: base64(o) } }))] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: 2000 },
      }),
    });
    if (!r.ok) throw new Error(`Gemini ${r.status}`);
    const parts = (await r.json()).candidates?.[0]?.content?.parts ?? [];
    const lignes = lireLecture(parts.map((p) => p.text ?? "").join(""), lues.length);
    if (!lignes) throw new Error("lecture illisible");
    lues.forEach(({ m }, i) => { if (lignes[i]) m.lecture = lignes[i]; });
  } catch (e) {
    console.error("lecture des photos", e.message);
  }
}
