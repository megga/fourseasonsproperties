// La fiche d'une annonce du site, prête à composer : ses mots (la gestion,
// /api/gestion/annonces/<slug>/fiche) et ses photos, lues sous la gestion
// avec la clé d'Alix. Servie à fiche_pdf (annonces.js) et aux envois
// accordés par Greg à ses partenaires (partenaires/greg.js).
import { gestion, nomDuSite } from "../gestion.js";
import { composerFiche } from "./pdf.js";
import { choisirPhotos } from "../choix-photos.js";

const PHOTOS_FICHE = 11;
const normaliser = (r) => String(r ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");

/** Une photo du site, lue sous la gestion avec la clé d'Alix. */
export async function photoDuSite(env, compte, chemin) {
  const r = await fetch(`${env.GESTION_URL.replace(/\/$/, "")}${chemin}`, {
    headers: { authorization: `Bearer ${env.GESTION_ALIX_CLE}`, "x-gestion-compte": compte },
  });
  if (!r.ok) throw new Error(`photo ${chemin} : ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Le slug du bien en ligne qui porte cette référence (écrite n'importe comment), ou une erreur. */
export async function slugParReference(env, compte, reference) {
  const r = await gestion(env, compte, "GET", "/resume");
  // L'actuelle, ou une ancienne : un partenaire a pu noter la référence d'avant (gestion/references.mjs).
  const voulue = normaliser(reference);
  const a = (r.annonces || []).find((x) => !x.masquee && voulue && [x.reference, ...(x.anciennesReferences || [])].some((y) => normaliser(y) === voulue));
  if (!a) throw new Error(`aucun bien en ligne n'a la référence ${String(reference).slice(0, 40)}`);
  return a.slug;
}

/**
 * {fiche, photos} d'une annonce du site ; une photo illisible est seulement
 * omise. Gemini choisit la couverture et les plus belles parmi les vingt
 * premières (choix-photos.js), sauf `garderOrdre` : alors les premières, dans
 * l'ordre du site.
 */
export async function ficheDuSite(env, compte, slug, { langue = "fr", photosMax, garderOrdre = false } = {}) {
  const { fiche } = await gestion(env, compte, "GET", `/annonces/${encodeURIComponent(slug)}/fiche?langue=${langue === "en" ? "en" : "fr"}`);
  // Le site du bien sur la fiche de marque : Marbella et Dubaï ont le leur.
  if (fiche.contact) fiche.contact.site = nomDuSite(env, slug);
  const max = Math.min(Math.max(Number(photosMax) || PHOTOS_FICHE, 1), 30);
  const choisir = !garderOrdre && Boolean(env.GEMINI_API_KEY);
  const photos = [];
  for (const chemin of fiche.photos.slice(0, choisir ? Math.max(max, 20) : max)) {
    photos.push(await photoDuSite(env, compte, chemin).catch((x) => (console.warn("fiche", x.message), null)));
  }
  const lues = photos.filter(Boolean);
  return { fiche, photos: choisir ? await choisirPhotos(env, lues, { max }) : lues.slice(0, max) };
}

export const slugFichier = (t) =>
  String(t || "fiche").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "fiche";

/** Le PDF d'une annonce du site : {octets, nom, titre}. */
export async function pdfDuSite(env, compte, slug, { version = "marque", langue = "fr", sansPrix = false, photosMax } = {}) {
  const { fiche, photos } = await ficheDuSite(env, compte, slug, { langue, photosMax });
  if (version === "anonyme") fiche.contact = null;
  const octets = await composerFiche(fiche, photos, { version, sansPrix });
  return { octets, nom: `${slugFichier(fiche.titre)}.pdf`, titre: fiche.titre, photos: photos.length };
}
