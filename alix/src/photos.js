// Ranger les photos d'une annonce sur WhatsApp : « mets la troisième en
// couverture », « supprime la dernière », « remets-les dans cet ordre ».
// Les numéros sont ceux de voir_annonce (1 = la couverture, qui est aussi la
// vignette du portefeuille). Chaque outil relit les photos, calcule la
// nouvelle liste et l'envoie à la gestion avec celle qu'il a lue
// (PUT /api/gestion/annonces/<slug>/photos, gestion/photos.mjs du site) :
// si elles ont changé entre-temps, rien n'est écrit.
import { court, gestion } from "./gestion.js";

const slugSeul = { slug: { type: "string" } };

export const OUTILS_PHOTOS = [
  {
    name: "couverture_photo",
    description: "Met une photo d'une annonce en couverture (première de la fiche et vignette du portefeuille), par son numéro dans voir_annonce.",
    parameters: { type: "object", additionalProperties: false, required: ["slug", "numero"], properties: { ...slugSeul, numero: { type: "integer", minimum: 1 } } },
  },
  {
    name: "ordonner_photos",
    description: "Remet les photos d'une annonce dans un nouvel ordre : la liste de TOUS leurs numéros actuels (voir_annonce), dans l'ordre voulu, la couverture d'abord.",
    parameters: { type: "object", additionalProperties: false, required: ["slug", "ordre"], properties: { ...slugSeul, ordre: { type: "array", minItems: 2, items: { type: "integer", minimum: 1 } } } },
  },
  {
    name: "retirer_photos",
    description: "Retire des photos d'une annonce, par leurs numéros dans voir_annonce. Elles restent récupérables. Une annonce garde au moins une photo.",
    parameters: { type: "object", additionalProperties: false, required: ["slug", "numeros"], properties: { ...slugSeul, numeros: { type: "array", minItems: 1, items: { type: "integer", minimum: 1 } } } },
  },
];
export const NOMS_PHOTOS = new Set(OUTILS_PHOTOS.map((o) => o.name));

/** Les photos d'une annonce, numérotées comme les lit Alix. */
export function listePhotos(photos) {
  if (!photos?.length) return "Photos : aucune (pas encore en ligne)";
  return [`Photos (${photos.length}, la 1 en couverture) :`, ...photos.map(([, legende], i) => `${i + 1}. ${court(legende, 80)}`)].join("\n");
}

const verifier = (numeros, n) => {
  const faux = numeros.find((x) => !Number.isInteger(x) || x < 1 || x > n);
  if (faux != null) throw new Error(`il n'y a pas de photo ${faux} : l'annonce en a ${n}`);
  if (new Set(numeros).size !== numeros.length) throw new Error("un numéro apparaît deux fois");
};

/** L'outil demandé ; null si ce n'est pas un outil de photos. */
export async function outilPhotos(env, nom, e, etat) {
  if (!NOMS_PHOTOS.has(nom)) return null;
  const slug = encodeURIComponent(e.slug);
  const { annonce } = await gestion(env, etat.compte, "GET", `/annonces/${slug}`);
  const avant = (annonce.photos || []).map(([f]) => f);
  const n = avant.length;
  let photos;
  let fait;

  if (nom === "couverture_photo") {
    const k = Number(e.numero);
    verifier([k], n);
    if (k === 1) return "Cette photo est déjà la couverture : rien à changer.";
    photos = [avant[k - 1], ...avant.filter((_, i) => i !== k - 1)];
    fait = `Photo ${k} mise en couverture (en tête de la fiche et en vignette du portefeuille)`;
  } else if (nom === "ordonner_photos") {
    const ordre = (e.ordre || []).map(Number);
    verifier(ordre, n);
    if (ordre.length !== n) throw new Error(`donne l'ordre des ${n} photos, chacune une fois : il en manque`);
    photos = ordre.map((k) => avant[k - 1]);
    fait = "Photos remises dans l'ordre demandé";
  } else {
    const numeros = (e.numeros || []).map(Number);
    verifier(numeros, n);
    if (numeros.length >= n) throw new Error("une annonce garde au moins une photo : pour la retirer du site, supprimer_annonce");
    photos = avant.filter((_, i) => !numeros.includes(i + 1));
    fait = `${numeros.length} photo(s) retirée(s) (${numeros.sort((a, b) => a - b).join(", ")}), récupérables au besoin ; il en reste ${photos.length}${numeros.includes(1) ? ", et la suivante devient la couverture" : ""}`;
  }

  await gestion(env, etat.compte, "PUT", `/annonces/${slug}/photos`, { avant, photos });
  return `${fait}. Le site sera à jour dans quelques minutes. Les numéros ont changé : relis-les avec voir_annonce avant d'autres changements.`;
}
