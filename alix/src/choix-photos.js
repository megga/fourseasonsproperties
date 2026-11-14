// Le choix des photos d'une fiche PDF (Julien, 12.11.2026 : « choisir les plus
// belles photos et la meilleure couverture ») : Gemini regarde les photos du
// bien et rend la couverture, puis les plus belles, dans l'ordre d'une visite.
// Il écarte les floues, les sombres, les doublons, les plans et les captures.
// Sans Gemini, ou s'il ne répond pas, l'ordre d'origine reste.
import { base64 } from "./humeur.js";
import { typeImage } from "./fiche/pdf.js";

const DELAI = 45_000;
const CANDIDATES = 20;
const POIDS_PHOTO = 3_000_000;
const POIDS_TOTAL = 14_000_000; // sous la limite de 20 Mo d'une requête à Gemini

export const CONSIGNE_CHOIX = `Voici les photos d'un bien immobilier de prestige, numérotées dans l'ordre où elles sont jointes (1, 2, 3…). Tu choisis celles d'une fiche de présentation imprimée.
- La couverture d'abord : la plus belle vue d'ensemble du bien (la façade, le jardin ou la vue), nette, lumineuse, plutôt horizontale.
- Puis les plus belles, dans l'ordre d'une visite : extérieurs et vue, séjour, cuisine, chambres, salles de bains, détails.
- Écarte les photos floues, sombres, de travers, en double ou presque, les plans, les logos et les captures d'écran.
Rends un JSON : {"ordre": [numéros]}, la couverture en premier, au plus MAX photos.`;

/** Les numéros rendus, contrôlés (1 à n, sans doublon), ou null. */
export function lireChoix(texte, n, max) {
  try {
    const v = JSON.parse(String(texte ?? "").replace(/^```(?:json)?\s*|\s*```$/g, ""));
    const ordre = [...new Set((v?.ordre || []).map(Number))].filter((i) => Number.isInteger(i) && i >= 1 && i <= n).slice(0, max);
    return ordre.length ? ordre : null;
  } catch {
    // Une réponse coupée (« {"ordre": [4, 1, 7 ») : on garde les numéros lus.
    const m = /"ordre"\s*:\s*\[([\d,\s]*)/.exec(String(texte ?? ""));
    const ordre = m ? [...new Set(m[1].split(",").map((x) => Number(x.trim())))].filter((i) => Number.isInteger(i) && i >= 1 && i <= n).slice(0, max) : [];
    return ordre.length ? ordre : null;
  }
}

/**
 * Les photos de la fiche, la couverture d'abord, au plus `max` : celles que
 * Gemini choisit parmi les vingt premières, ou les premières dans leur ordre.
 */
export async function choisirPhotos(env, photos, { max = 11 } = {}, envoi = fetch) {
  const lisibles = photos.filter((o) => o?.length && typeImage(o));
  if (!env.GEMINI_API_KEY || lisibles.length <= 1) return lisibles.slice(0, max);
  const candidates = [];
  let poids = 0;
  for (const o of lisibles.slice(0, CANDIDATES)) {
    if (o.length > POIDS_PHOTO || poids + o.length > POIDS_TOTAL) continue;
    candidates.push(o);
    poids += o.length;
  }
  if (candidates.length <= 1) return lisibles.slice(0, max);
  try {
    const modele = env.GEMINI_MODELE || "gemini-3.6-flash";
    const r = await envoi(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": env.GEMINI_API_KEY, "content-type": "application/json" },
      signal: AbortSignal.timeout(DELAI),
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [
            { text: CONSIGNE_CHOIX.replace("MAX", String(max)) },
            ...candidates.map((o) => ({ inline_data: { mime_type: typeImage(o) === "png" ? "image/png" : "image/jpeg", data: base64(o) } })),
          ],
        }],
        generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: 2000 },
      }),
    });
    if (!r.ok) throw new Error(`Gemini ${r.status}`);
    const parts = (await r.json()).candidates?.[0]?.content?.parts ?? [];
    const ordre = lireChoix(parts.map((p) => p.text ?? "").join(""), candidates.length, max);
    if (!ordre) throw new Error("choix illisible");
    return ordre.map((i) => candidates[i - 1]);
  } catch (e) {
    console.error("choix des photos", e.message);
    return lisibles.slice(0, max);
  }
}
