// La traduction en anglais, faite par la gestion elle-même (Julien, 19.11.2026) : on écrit en français, l'anglais
// se fabrique à l'enregistrement. Plus de champ « anglais » à remplir à la main.
//
// Gemini (le même modèle que la rédactrice d'Alix), avec deux réglages sur le projet Pages myproperties-preview (la gestion ne tourne que là) :
//   GEMINI_API_KEY   la clé de l'API Gemini (secret)
//   GEMINI_MODELE    facultatif : gemini-3.6-flash par défaut
//
// La description garde exactement la forme du français (mêmes paragraphes, intertitres et listes, dans le même
// ordre) : sans quoi la chaîne de génération du site s'arrête sur l'appariement (serveur.mjs, appliquer).
// Alix, qui rédige déjà l'anglais elle-même, passe ses textes dans `en` : ils ne sont jamais retraduits.

const DELAI = 40_000;
const ESSAIS = 2;

const CONSIGNES = `Tu traduis du français à l'anglais les textes d'une annonce immobilière de prestige (Genève, Dubaï, Marbella) pour le site de Four Seasons Properties.

- Traduis fidèlement, avec le ton sobre et élégant d'une agence de luxe, sans rien ajouter ni retrancher : aucun fait, chiffre, nom ou adjectif en plus.
- Garde exactement la forme : mêmes champs, mêmes paragraphes, mêmes intertitres, mêmes éléments de liste, dans le même ordre.
- Une description est une liste de blocs : une chaîne (un paragraphe), ["titre", texte] (un intertitre) ou ["liste", [éléments]] (une liste). Rends la même liste de blocs, traduite.
- Une adresse reste une adresse : « 1223 Cologny, Genève » devient « 1223 Cologny, Geneva ». Les noms de lieux, de rues et de résidences gardent leur nom propre.
- Jamais de point médian (·) ni de tiret long (— ou –) : une virgule, des parenthèses ou une nouvelle phrase.
- Anglais britannique.

Tu reçois un JSON {"titre", "accroche", "description", "adresse"} (certains champs peuvent manquer) et tu rends le JSON de même forme, en anglais, et rien d'autre.`;

/** La forme d'une description : « p », « t », « l3 »… pour comparer les langues (comme serveur.mjs). */
function forme(description) {
  return (description || []).map((b) => (typeof b === "string" ? "p" : b[0] === "titre" ? "t" : "l" + b[1].length)).join(",");
}

const propre = (v) => String(v ?? "").replace(/\s*[—–]\s*/g, ", ").replace(/\s*·\s*/g, ", ").replace(/\s+/g, " ").trim();

/** Les textes anglais lus dans la réponse, avec la forme du français, ou une erreur. */
export function lireTraduction(brut, source) {
  let v;
  try {
    v = JSON.parse(String(brut ?? "").replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new Error("traduction illisible");
  }
  const t = {};
  for (const k of ["titre", "accroche", "adresse"]) {
    if (source[k] == null) continue;
    if (typeof v?.[k] !== "string" || !propre(v[k])) throw new Error(`traduction incomplète (${k})`);
    t[k] = propre(v[k]);
  }
  if (source.description != null) {
    const blocs = Array.isArray(v?.description) ? v.description : [];
    const net = blocs.map((b) => {
      if (typeof b === "string") return propre(b);
      if (Array.isArray(b) && b[0] === "titre") return ["titre", propre(b[1])];
      if (Array.isArray(b) && b[0] === "liste" && Array.isArray(b[1])) return ["liste", b[1].map(propre)];
      return null;
    });
    if (net.includes(null) || net.some((b) => (typeof b === "string" ? !b : b[0] === "titre" ? !b[1] : b[1].some((i) => !i)))) {
      throw new Error("traduction incomplète (description)");
    }
    if (forme(net) !== forme(source.description)) throw new Error("traduction de forme différente (description)");
    t.description = net;
  }
  return t;
}

/**
 * Traduit {titre, accroche, description (blocs), adresse} : seuls les champs donnés. Rend les mêmes champs en
 * anglais, ou lève (clé absente, Gemini en erreur, forme non gardée après deux essais).
 */
export async function traduire(env, source, envoi = fetch) {
  if (!env.GEMINI_API_KEY) throw new Error("traduction non réglée (GEMINI_API_KEY absent)");
  const donnee = {};
  for (const k of ["titre", "accroche", "description", "adresse"]) if (source[k] != null) donnee[k] = source[k];
  if (!Object.keys(donnee).length) return {};
  const modele = env.GEMINI_MODELE || "gemini-3.6-flash";
  let derniere;
  for (let i = 0; i < ESSAIS; i++) {
    try {
      const r = await envoi(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": env.GEMINI_API_KEY, "content-type": "application/json" },
        signal: AbortSignal.timeout(DELAI),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: CONSIGNES }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify(donnee) }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: 8000 },
        }),
      });
      if (!r.ok) throw new Error(`traduction ${r.status}`);
      const parts = (await r.json()).candidates?.[0]?.content?.parts ?? [];
      return lireTraduction(parts.map((p) => p.text ?? "").join(""), donnee);
    } catch (e) {
      derniere = e;
    }
  }
  throw derniere;
}

/**
 * Complète `champs.en` : ce qui est écrit en français et n'a pas son anglais est traduit. Ce qui est déjà donné en
 * anglais (Alix) reste tel quel. Rend un message d'erreur pour la gestion, ou null.
 */
export async function completerAnglais(env, champs, envoi = fetch) {
  const en = champs.en && typeof champs.en === "object" ? { ...champs.en } : {};
  const manque = {};
  for (const k of ["titre", "accroche", "description", "adresse"]) {
    if (champs[k] != null && en[k] == null) manque[k] = champs[k];
  }
  if (!Object.keys(manque).length) return null;
  try {
    champs.en = { ...en, ...(await traduire(env, manque, envoi)) };
    return null;
  } catch (e) {
    console.error("traduction", e.message);
    return /non réglée/.test(e.message)
      ? "La traduction en anglais n'est pas réglée sur ce site : prévenez Julien."
      : "La traduction en anglais n'a pas abouti. Réessayez dans un instant.";
  }
}
